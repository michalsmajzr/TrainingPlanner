using Microsoft.EntityFrameworkCore;
using TrainingPlanner.Application.Abstractions;
using TrainingPlanner.Domain.Workouts.Enums;

namespace TrainingPlanner.Application.Workouts.Commands;

public sealed record UpdateWorkoutSetCommand(
    Guid WorkoutId,
    Guid WorkoutExerciseId,
    Guid SetId,
    string UserId,
    decimal? WeightKg,
    int? Repetitions);

public sealed class UpdateWorkoutSetCommandHandler(IApplicationDbContext dbContext) : ICommandHandler<UpdateWorkoutSetCommand, bool>
{
    public async Task<Result<bool>> Handle(UpdateWorkoutSetCommand command, CancellationToken cancellationToken)
    {
        if (command.WeightKg is < 0 or > 99999.99m
            || (command.WeightKg.HasValue && decimal.Round(command.WeightKg.Value, 2) != command.WeightKg.Value)
            || command.Repetitions is <= 0)
        {
            return Result<bool>.Failure(new Error("workout_set.invalid_values", "Invalid weight or repetitions."));
        }

        var exercise = await dbContext.WorkoutExercises
            .Include(x => x.Workout)
            .Include(x => x.WorkoutSets)
            .FirstOrDefaultAsync(
                x => x.Id == command.WorkoutExerciseId
                    && x.WorkoutId == command.WorkoutId
                    && x.Workout.UserId == command.UserId,
                cancellationToken);

        var set = exercise?.WorkoutSets.FirstOrDefault(x => x.Id == command.SetId);

        if (exercise is null || set is null)
        {
            return Result<bool>.Failure(new Error("workout_set.not_found", "Workout set was not found."));
        }

        if (exercise.Workout.Status != WorkoutStatus.InProgress)
        {
            return Result<bool>.Failure(new Error("workout.not_in_progress", "Workout is no longer in progress."));
        }

        set.WeightKg = command.WeightKg;
        set.Repetitions = command.Repetitions;
        await dbContext.SaveChangesAsync(cancellationToken);

        return Result<bool>.Success(true);
    }
}
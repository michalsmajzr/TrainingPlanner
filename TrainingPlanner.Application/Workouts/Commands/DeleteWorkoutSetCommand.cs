using Microsoft.EntityFrameworkCore;
using TrainingPlanner.Application.Abstractions;
using TrainingPlanner.Domain.Workouts.Enums;

namespace TrainingPlanner.Application.Workouts.Commands;

public sealed record DeleteWorkoutSetCommand(
    Guid WorkoutId,
    Guid WorkoutExerciseId,
    Guid SetId,
    string UserId);

public sealed class DeleteWorkoutSetCommandHandler(IApplicationDbContext dbContext) : ICommandHandler<DeleteWorkoutSetCommand, bool>
{
    public async Task<Result<bool>> Handle(DeleteWorkoutSetCommand command, CancellationToken cancellationToken)
    {
        var set = await dbContext.WorkoutSets
            .Include(x => x.WorkoutExercise)
                .ThenInclude(x => x.Workout)
            .FirstOrDefaultAsync(
                x => x.Id == command.SetId
                    && x.WorkoutExerciseId == command.WorkoutExerciseId
                    && x.WorkoutExercise.WorkoutId == command.WorkoutId
                    && x.WorkoutExercise.Workout.UserId == command.UserId,
                cancellationToken);

        if (set is null)
        {
            return Result<bool>.Failure(new Error("workout_set.not_found", "Workout set was not found."));
        }

        if (set.WorkoutExercise.Workout.Status != WorkoutStatus.InProgress)
        {
            return Result<bool>.Failure(new Error("workout.not_in_progress", "Workout is no longer in progress."));
        }

        dbContext.WorkoutSets.Remove(set);
        await dbContext.SaveChangesAsync(cancellationToken);

        return Result<bool>.Success(true);
    }
}

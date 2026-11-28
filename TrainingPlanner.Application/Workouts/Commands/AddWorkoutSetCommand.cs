using Microsoft.EntityFrameworkCore;
using TrainingPlanner.Application.Abstractions;
using TrainingPlanner.Domain.Workouts.Enums;
using TrainingPlanner.Domain.Workouts.Workouts;

namespace TrainingPlanner.Application.Workouts.Commands;

public sealed record AddWorkoutSetCommand(
    Guid WorkoutId,
    Guid WorkoutExerciseId,
    string UserId);

public sealed class AddWorkoutSetCommandHandler(IApplicationDbContext dbContext) : ICommandHandler<AddWorkoutSetCommand, Guid>
{
    public async Task<Result<Guid>> Handle(AddWorkoutSetCommand command, CancellationToken cancellationToken)
    {
        var exercise = await dbContext.WorkoutExercises
            .Include(x => x.Workout)
            .Include(x => x.WorkoutSets)
            .FirstOrDefaultAsync(
                x => x.Id == command.WorkoutExerciseId
                    && x.WorkoutId == command.WorkoutId
                    && x.Workout.UserId == command.UserId,
                cancellationToken);

        if (exercise is null)
        {
            return Result<Guid>.Failure(new Error("workout_exercise.not_found", "Workout exercise was not found."));
        }

        if (exercise.Workout.Status != WorkoutStatus.InProgress)
        {
            return Result<Guid>.Failure(new Error("workout.not_in_progress", "Workout is no longer in progress."));
        }

        var set = new WorkoutSet
        {
            Id = Guid.NewGuid(),
            WorkoutExerciseId = exercise.Id,
            Position = exercise.WorkoutSets
                .Select(x => x.Position)
                .DefaultIfEmpty(0)
                .Max() + 1
        };

        dbContext.WorkoutSets.Add(set);
        await dbContext.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Success(set.Id);
    }
}

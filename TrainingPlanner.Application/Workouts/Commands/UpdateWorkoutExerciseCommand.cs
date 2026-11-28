using Microsoft.EntityFrameworkCore;
using TrainingPlanner.Application.Abstractions;
using TrainingPlanner.Domain.Workouts.Enums;

namespace TrainingPlanner.Application.Workouts.Commands;

public sealed record UpdateWorkoutExerciseCommand(
    Guid WorkoutId,
    Guid WorkoutExerciseId,
    string UserId,
    Guid ExerciseId);

public sealed class UpdateWorkoutExerciseCommandHandler(IApplicationDbContext dbContext) : ICommandHandler<UpdateWorkoutExerciseCommand, bool>
{
    public async Task<Result<bool>> Handle(UpdateWorkoutExerciseCommand command, CancellationToken cancellationToken)
    {
        var workoutExercise = await dbContext.WorkoutExercises
            .Include(x => x.Workout)
            .FirstOrDefaultAsync(
                x => x.Id == command.WorkoutExerciseId
                    && x.WorkoutId == command.WorkoutId
                    && x.Workout.UserId == command.UserId,
                cancellationToken);

        if (workoutExercise is null)
        {
            return Result<bool>.Failure(new Error("workout_exercise.not_found", "Workout exercise was not found."));
        }

        if (workoutExercise.Workout.Status != WorkoutStatus.InProgress)
        {
            return Result<bool>.Failure(new Error("workout.not_in_progress", "Workout is no longer in progress."));
        }

        var exerciseExists = await dbContext.Exercises
            .AnyAsync(x => x.Id == command.ExerciseId, cancellationToken);
        if (!exerciseExists)
        {
            return Result<bool>.Failure(new Error("exercise.not_found", "Exercise was not found."));
        }

        workoutExercise.ExerciseId = command.ExerciseId;
        await dbContext.SaveChangesAsync(cancellationToken);

        return Result<bool>.Success(true);
    }
}
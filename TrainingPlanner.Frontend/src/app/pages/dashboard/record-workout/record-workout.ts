import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { formatDate } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { debounceTime, finalize } from 'rxjs';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmItemImports } from '@spartan-ng/helm/item';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucidePlus, lucideX } from '@ng-icons/lucide';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PageLayoutComponent } from '@components/page-layout/page-layout';
import { PageHeaderComponent } from '@components/page-header/page-header';
import { HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { lucidePencil } from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';

interface WorkoutSetDto {
  id: string;
  position: number;
  weightKg: number | null;
  repetitions: number | null;
}

interface WorkoutExerciseDto {
  id: string;
  exerciseId: string;
  name: string;
  isDefault: boolean;
  position: number;
  sets: WorkoutSetDto[];
}

interface WorkoutSetRow extends WorkoutSetDto {
  form: FormGroup<{
    weightKg: FormControl<number | null>;
    repetitions: FormControl<number | null>;
  }>;
}

interface WorkoutExerciseRow extends Omit<WorkoutExerciseDto, 'sets'> {
  sets: WorkoutSetRow[];
}

@Component({
  selector: 'app-record-workout',
  imports: [
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmCardImports,
    HlmItemImports,
    TranslatePipe,
    PageLayoutComponent,
    PageHeaderComponent,
    HlmAlertDialogImports,
    ReactiveFormsModule,
    HlmInputImports
  ],
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucidePlus,
      lucidePencil,
      lucideX
    })],
  templateUrl: './record-workout.html',
  styles: `
    input[type='number'] { appearance: textfield; -moz-appearance: textfield; }
    input[type='number']::-webkit-inner-spin-button,
    input[type='number']::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  `,
})
export class RecordWorkoutPage implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly translate = inject(TranslateService);

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly addExerciseLink = viewChild<ElementRef<HTMLAnchorElement>>('addExerciseLink');
  private readonly pendingSaves = new Set<string>();
  readonly exercises = signal<WorkoutExerciseRow[]>([]);
  readonly addingSets = signal<ReadonlySet<string>>(new Set());
  readonly deletingSets = signal<ReadonlySet<string>>(new Set());
  readonly savingSets = signal<ReadonlySet<string>>(new Set());
  readonly isCreating = signal(false);
  readonly workoutId = signal<string | null>(null);
  readonly startedAt = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  pageTitle(): string {
    const title = this.translate.instant('RECORD_WORKOUT.TITLE');

    const date = this.startedAt();
    if (!date) {
      return title;
    }

    const format = this.translate.instant('RECORD_WORKOUT.DATE_FORMAT');
    const formattedDate = formatDate(date, format, this.translate.currentLang() || 'cs');

    return `${title} ${formattedDate}`;
  }

  ngOnInit(): void {
    const id = this.route.snapshot.queryParamMap.get('workoutId');
    if (id) {
      this.workoutId.set(id);
      this.loadWorkout(id);
    } else {
      this.createWorkout();
    }
  }

  private createSetRow(set: WorkoutSetDto, exerciseId: string): WorkoutSetRow {
    const row: WorkoutSetRow = {
      ...set,
      form: new FormGroup({
        weightKg: new FormControl<number | null>(set.weightKg, [
          Validators.min(0),
          Validators.max(99999.99),
          Validators.pattern(/^\d+(\.\d{1,2})?$/),
        ]),
        repetitions: new FormControl<number | null>(set.repetitions, [
          Validators.min(1),
          Validators.max(2147483647),
          Validators.pattern(/^\d+$/),
        ]),
      }),
    };

    row.form.valueChanges.pipe(
      debounceTime(500),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      if (this.exercises().some(exercise =>
        exercise.id === exerciseId && exercise.sets.some(set => set.id === row.id),
      )) {
        this.saveSet(exerciseId, row);
      }
    });

    return row;
  }

  private loadWorkout(id: string): void {
    this.http.get<{
      startedAt: string;
      exercises: WorkoutExerciseDto[];
    }>('/api/workout/' + encodeURIComponent(id)).subscribe({
      next: workout => {
        this.startedAt.set(workout.startedAt);

        this.exercises.set(
          [...workout.exercises]
            .sort((a, b) => a.position - b.position)
            .map(exercise => ({
              ...exercise,
              sets: [...exercise.sets]
                .sort((a, b) => a.position - b.position)
                .map(set => this.createSetRow(set, exercise.id)),
            })),
        );

        if (this.route.snapshot.fragment === 'add-exercise') {
          afterNextRender(() => {
            this.addExerciseLink()?.nativeElement.scrollIntoView({ block: 'end' });
          }, { injector: this.injector });
        }
      },
      error: () =>
        this.errorMessage.set(
          this.translate.instant('RECORD_WORKOUT.LOAD_FAILED'),
        ),
    });
  }

  private createWorkout(): void {
    if (this.isCreating() || this.workoutId()) return;
    this.isCreating.set(true);
    this.errorMessage.set(null);

    this.http.post<{ id: string }>('/api/workout', {}).pipe(
      finalize(() => this.isCreating.set(false)),
    ).subscribe({
      next: result => {
        this.workoutId.set(result.id);
        this.loadWorkout(result.id);
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { workoutId: result.id },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      },
      error: (_error: HttpErrorResponse) => {
        this.errorMessage.set(this.translate.instant('RECORD_WORKOUT.FAILED'));
      },
    });
  }

  deleteExercise(workoutExerciseId: string): void {
    const workoutId = this.workoutId();
    if (!workoutId) {
      return;
    }

    this.errorMessage.set(null);

    this.http.delete<void>('/api/workout/' + encodeURIComponent(workoutId) + '/exercises/' + encodeURIComponent(workoutExerciseId))
      .subscribe({
        next: () => {
          this.exercises.update(exercises => exercises.filter(exercise => exercise.id !== workoutExerciseId),
          );
        },
        error: (_error: HttpErrorResponse) => {
          this.errorMessage.set(
            this.translate.instant('RECORD_WORKOUT.DELETE_FAILED'),
          );
        },
      });
  }

  addSet(exerciseId: string): void {
    const workoutId = this.workoutId();
    if (!workoutId || this.addingSets().has(exerciseId)) return;

    this.addingSets.update(ids => new Set([...ids, exerciseId]));

    const url ='/api/workout/' + encodeURIComponent(workoutId) + '/exercises/' + encodeURIComponent(exerciseId) + '/sets';

    this.http.post<{ id: string }>(url, {}).pipe(
      finalize(() => {
        this.addingSets.update(ids => {
          const next = new Set(ids);
          next.delete(exerciseId);
          return next;
        });
      }),
    ).subscribe({
      next: result => {
        this.exercises.update(exercises =>
          exercises.map(exercise => {
            if (exercise.id !== exerciseId) return exercise;

            const position =
              Math.max(0, ...exercise.sets.map(set => set.position)) + 1;

            return {
              ...exercise,
              sets: [
                ...exercise.sets,
                this.createSetRow({
                  id: result.id,
                  position,
                  weightKg: null,
                  repetitions: null,
                }, exerciseId),
              ],
            };
          }),
        );

      },
      error: () =>
        toast.error(this.translate.instant('RECORD_WORKOUT.ADD_SET_FAILED')),
    });
  }

  saveSet(exerciseId: string, set: WorkoutSetRow): void {
    const workoutId = this.workoutId();
    if (!workoutId || this.deletingSets().has(set.id)) return;

    const setExists = this.exercises().some(exercise => exercise.id === exerciseId && exercise.sets.some(row => row.id === set.id));
    if (!setExists) return;

    if (this.savingSets().has(set.id)) {
      this.pendingSaves.add(set.id);
      return;
    }

    if (set.form.invalid) {
      set.form.markAllAsTouched();
      toast.error(this.translate.instant('RECORD_WORKOUT.INVALID_SET'));
      return;
    }

    const values = set.form.getRawValue();
    if (values.weightKg === set.weightKg && values.repetitions === set.repetitions) return;

    this.savingSets.update(ids => new Set([...ids, set.id]));

    const url = '/api/workout/' + encodeURIComponent(workoutId) + '/exercises/' + encodeURIComponent(exerciseId) + '/sets/' + encodeURIComponent(set.id);

    this.http.put<void>(url, values).pipe(
      finalize(() => {
        this.savingSets.update(ids => {
          const next = new Set(ids);
          next.delete(set.id);

          return next;
        });
        if (this.pendingSaves.delete(set.id) && !this.destroyRef.destroyed) {
          this.saveSet(exerciseId, set);
        }
      }),
    ).subscribe({
      next: () => {
        set.weightKg = values.weightKg;
        set.repetitions = values.repetitions;
      },
      error: () =>
        toast.error(this.translate.instant('RECORD_WORKOUT.SAVE_SET_FAILED')),
    });
  }

  deleteSet(exerciseId: string, set: WorkoutSetRow): void {
    const workoutId = this.workoutId();
    if (!workoutId || this.deletingSets().has(set.id) || this.savingSets().has(set.id)) return;

    this.deletingSets.update(ids => new Set([...ids, set.id]));
    this.pendingSaves.delete(set.id);
    set.form.disable({ emitEvent: false });

    const url = '/api/workout/' + encodeURIComponent(workoutId) + '/exercises/' + encodeURIComponent(exerciseId) + '/sets/' + encodeURIComponent(set.id);

    this.http.delete<void>(url).pipe(
      finalize(() => {
        this.deletingSets.update(ids => {
          const next = new Set(ids);
          next.delete(set.id);
          return next;
        });
      }),
    ).subscribe({
      next: () => {
        this.exercises.update(exercises =>
          exercises.map(exercise =>
            exercise.id !== exerciseId
              ? exercise
              : {
                ...exercise,
                sets: exercise.sets.filter(row => row.id !== set.id),
              },
          ),
        );
      },
      error: () => {
        set.form.enable({ emitEvent: false });
        toast.error(this.translate.instant('RECORD_WORKOUT.DELETE_SET_FAILED'));
      },
    });
  }
}

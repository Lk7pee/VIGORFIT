import { z } from 'zod'

export const goals = {
  mass: 'Ganho de massa muscular', definition: 'Hipertrofia com definição',
  loss: 'Emagrecimento', recomposition: 'Recomposição corporal',
  strength: 'Ganho de força', fitness: 'Condicionamento físico', maintenance: 'Manutenção',
} as const
export const levels = {
  beginner: 'Iniciante', intermediate: 'Intermediário', advanced: 'Avançado', returning: 'Retornando aos treinos',
} as const
export const equipment = {
  machine: 'Máquinas', cable: 'Polias e cabos', dumbbell: 'Halteres',
  barbell: 'Barras livres', bodyweight: 'Peso corporal',
} as const
export const muscles = {
  chest: 'Peitoral', back: 'Costas', shoulders: 'Ombros', biceps: 'Bíceps',
  triceps: 'Tríceps', quads: 'Quadríceps', hamstrings: 'Posteriores de coxa',
  glutes: 'Glúteos', calves: 'Panturrilhas', core: 'Abdômen', adductors: 'Adutores',
} as const
export const cardioTypes = {
  treadmill: 'Esteira', bike: 'Bicicleta', elliptical: 'Elíptico', walk: 'Caminhada', run: 'Corrida',
} as const
export const splits = { auto: 'Automática', full: 'Corpo inteiro', upperLower: 'Superior / inferior', ppl: 'Empurrar / puxar / pernas' } as const
export const intensityLabels = { light: 'Leve', moderate: 'Moderada', high: 'Alta' } as const

const keys = <T extends Record<string, string>>(labels: T) => Object.keys(labels) as (keyof T & string)[]
const boundedText = z.string().trim()
const id = boundedText.min(1).max(100)
const timestamp = z.number().int().min(0).max(8.64e15)
const numberIn = (min: number, max: number) => z.number().finite().min(min).max(max)
const integerIn = (min: number, max: number) => numberIn(min, max).int()
export const profileSchema = z.object({
  name: boundedText.min(2, 'Informe um nome com pelo menos 2 caracteres.').max(50),
  age: integerIn(18, 100), height: numberIn(100, 250), weight: numberIn(25, 350),
  goal: z.enum(keys(goals)), focus: z.enum(keys(muscles)).optional(), level: z.enum(keys(levels)),
  pauseWeeks: integerIn(0, 520), days: integerIn(1, 6), minutes: integerIn(15, 120),
  shift: z.enum(['morning', 'afternoon', 'night']), gym: boundedText.max(60),
  equipment: z.array(z.enum(keys(equipment))).min(1, 'Selecione pelo menos um tipo de equipamento.'),
  machines: z.array(id).max(100),
  excluded: z.array(id).max(100),
  noBarbell: z.boolean(), cardio: z.boolean(), functional: z.boolean(),
  restrictions: boundedText.max(400), limitedAreas: z.array(z.enum(keys(muscles))).max(11),
  consent: z.literal(true), split: z.enum(keys(splits)), demo: z.boolean().optional(),
})

export const prescriptionSchema = z.object({
  exerciseId: id, sets: integerIn(1, 8), min: integerIn(1, 60), max: integerIn(1, 60),
  rest: integerIn(15, 600), reserve: integerIn(1, 6),
}).refine((value) => value.min <= value.max, 'Faixa de repetições inválida.')
export const workoutSchema = z.object({
  id, name: boundedText.min(1).max(80), day: integerIn(0, 6), minutes: integerIn(1, 120),
  exercises: z.array(prescriptionSchema).min(1).max(12),
}).refine(({ exercises }) => new Set(exercises.map((item) => item.exerciseId)).size === exercises.length)
const planSchema = z.object({
  name: boundedText.min(1).max(80), phase: z.enum(['Readaptação', 'Base técnica', 'Desenvolvimento']),
  workouts: z.array(workoutSchema).max(6), note: boundedText.max(300),
})
const setSchema = z.object({
  exerciseId: id, reps: integerIn(1, 150), kg: numberIn(0, 1500),
  reserve: integerIn(0, 10), technique: z.boolean(), at: timestamp,
})
const restSchema = z.object({
  remaining: integerIn(0, 86400), total: integerIn(1, 86400), endsAt: timestamp.nullable(),
  pausedWithWorkout: z.boolean().optional(),
}).refine((value) => value.remaining <= value.total)
const draftFields = {
  id, workout: workoutSchema, startedAt: timestamp, sets: z.array(setSchema).max(96),
  skipped: z.array(id).max(12), elapsedMs: numberIn(0, Number.MAX_SAFE_INTEGER),
}
const draftSchema = z.object({ ...draftFields, runningSince: timestamp.nullable(), rest: restSchema.nullable() })
const sessionSchema = z.object({
  ...draftFields, endedAt: timestamp, complete: z.boolean(),
}).refine((value) => value.endedAt >= value.startedAt)
const measurementSchema = z.object({
  id, at: timestamp, weight: numberIn(25, 350), height: numberIn(100, 250),
  waist: numberIn(10, 300).optional(), arm: numberIn(10, 300).optional(),
  chest: numberIn(10, 300).optional(), leg: numberIn(10, 300).optional(),
  custom: z.object({ name: boundedText.min(1).max(50), cm: numberIn(1, 300) }).optional(),
  photo: z.string().max(1_500_000).regex(/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/).optional(),
})
const cardioSchema = z.object({
  id, at: timestamp, type: z.enum(keys(cardioTypes)), minutes: integerIn(1, 600),
  distance: numberIn(0, 500).optional(), intensity: z.enum(keys(intensityLabels)),
})
const mobilitySchema = z.object({ id, at: timestamp, minutes: integerIn(1, 90) })

export const snapshotSchema = z.object({
  version: z.literal(1), profile: profileSchema, plan: planSchema,
  sessions: z.array(sessionSchema).max(5000), draft: draftSchema.nullable(),
  measures: z.array(measurementSchema).max(2000), cardio: z.array(cardioSchema).max(5000),
  mobility: z.array(mobilitySchema).max(5000),
})

export type Profile = z.infer<typeof profileSchema>
export type Muscle = keyof typeof muscles
export type Equipment = keyof typeof equipment
export type Prescription = z.infer<typeof prescriptionSchema>
export type Workout = z.infer<typeof workoutSchema>
export type Plan = z.infer<typeof planSchema>
export type SetLog = z.infer<typeof setSchema>
export type Draft = z.infer<typeof draftSchema>
export type Session = z.infer<typeof sessionSchema>
export type Measurement = z.infer<typeof measurementSchema>
export type Cardio = z.infer<typeof cardioSchema>
export type Snapshot = z.infer<typeof snapshotSchema>

export interface RecommendationService {
  reply(question: string, data: Snapshot): string | Promise<string>
}

export interface LocalDataRepository {
  read(): Promise<{ data: Snapshot | null; revision: number }>
  write(data: Snapshot | null, expectedRevision: number): Promise<number>
}

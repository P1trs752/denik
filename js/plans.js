// Tréninkové dny: cviky připravené dopředu. Bez obrazovky a bez zápisu.
import {lastPerformance} from './calc.js'

const READY = [['nohy', 'Nohy'], ['pull-a', 'Pull A'], ['push-a', 'Push A'], ['pull-b', 'Pull B'], ['push-b', 'Push B']]
export const isReady = id => READY.some(r => r[0] === id)
/** Připravené dny existují i bez uloženého záznamu, takže se na dvou zařízeních nezdvojí. Smazaný má hidden. */
export function allPlans(saved) {
  const ready = READY.map(([id, name], order) => ({id, name, order, exercises: [], ...saved.find(p => p.id === id)}))
  return [...ready, ...saved.filter(p => !isReady(p.id))].filter(p => !p.hidden).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
}
export const startPlan = p => ({planId: p.id, plan: p.name, exercises: p.exercises.map(({exId, name, sets}) => ({exId, name, sets: Array.from({length: sets}, () => ({reps: null, kg: null}))}))})
export const planFrom = exercises => exercises.map(({exId, name, sets}) => ({exId, name, sets: Math.max(1, sets.length)}))
export const sameExercises = (a, b) => a.length === b.length && a.every((x, i) => x.exId === b[i].exId)
/** Minulý výkon ze stejného dne. Když tam cvik ještě nebyl, tak z jakéhokoli tréninku. */
export const lastFor = (workouts, planId, exId, date, skipId) =>
  (planId && lastPerformance(workouts.filter(w => w.planId === planId), exId, date, skipId)) || lastPerformance(workouts, exId, date, skipId)
export const lastDone = (workouts, planId) => workouts.reduce((d, w) => w.planId === planId && (!d || w.date > d) ? w.date : d, null)

import { indexedRecords } from './storage'

export type ChatTurn = { question: string; reply: string; mode: 'ai' | 'rules' | 'plan' }
type ChatState = { turns: ChatTurn[]; day: string; used: number; epoch: number; deleted?: true }

const empty: ChatState = { turns: [], day: '', used: 0, epoch: 0 }
const localDay = () => new Date().toDateString()
export const demoChatKey = 'demo'
export const accountChatKey = (id: string) => 'account:' + id

export function chatRepository(scope: string, owner: string) {
  const records = indexedRecords<ChatState>('vigor-fit-ai-v1:' + scope, owner)
  return {
    async read() { return (await records.read()).data ?? empty },
    async reserve(limit: number, day = localDay()) {
      let accepted = false
      const { data } = await records.update(({ data }) => {
        const state = data ?? empty
        if (state.deleted) return
        const used = state.day === day ? state.used : 0
        if (used >= limit) return
        accepted = true
        return { ...state, day, used: used + 1 }
      })
      return { state: data ?? empty, accepted }
    },
    async append(epoch: number, turn: ChatTurn) {
      const { data } = await records.update(({ data }) => {
        if (!data || data.deleted || data.epoch !== epoch) return
        return { ...data, turns: [...data.turns.slice(-49), turn] }
      })
      return data ?? empty
    },
    async clear() {
      const { data } = await records.update(({ data }) => {
        const state = data ?? empty
        return { ...state, turns: [], epoch: state.epoch + 1 }
      })
      return data ?? empty
    },
    async erase() {
      await records.update(() => ({ ...empty, deleted: true }))
    },
  }
}

export const messagesLeft = (state: ChatState, limit: number, day = localDay()) =>
  state.deleted ? 0 : Math.max(0, limit - (state.day === day ? state.used : 0))

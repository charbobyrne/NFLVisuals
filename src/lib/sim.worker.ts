import { runSimulation, type SimRequest } from './simulate'
import { runTeamWhatIf, type TeamWhatIfRequest } from './teamWhatIf'

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<SimRequest | TeamWhatIfRequest>) => void) | null
  postMessage: (msg: unknown) => void
}

ctx.onmessage = (e) =>
  ctx.postMessage('kind' in e.data && e.data.kind === 'team' ? runTeamWhatIf(e.data) : runSimulation(e.data as SimRequest))

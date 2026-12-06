import { runSimulation, type SimRequest } from './simulate'

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<SimRequest>) => void) | null
  postMessage: (msg: unknown) => void
}

ctx.onmessage = (e) => ctx.postMessage(runSimulation(e.data))

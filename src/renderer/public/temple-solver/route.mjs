import { planTurn } from './state.mjs'
self.onmessage = ({ data }) => self.postMessage(planTurn(data))

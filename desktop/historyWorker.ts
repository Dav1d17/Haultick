import { parentPort, workerData } from 'node:worker_threads'
import { history } from './history'

parentPort!.postMessage(history(workerData))

import { host } from './host.mjs'

const receive = host((message) => postMessage(message))
onmessage = ({ data }) => receive(data)

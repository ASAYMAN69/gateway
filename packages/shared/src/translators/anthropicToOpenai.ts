// Compatibility shim: the implementation now lives in
// translators/anthropicToOpenai/{content,params,responses,stream} and
// translators/finishReasons.ts. Exports preserved for existing importers.
export { anthropicRequestToOpenAI } from "./anthropicToOpenai/index.js";
export {
  mapFinishReasonToAnthropic,
  openAIResponseToAnthropic,
  streamOpenAIToAnthropicSSE,
} from "./anthropicToOpenai/index.js";
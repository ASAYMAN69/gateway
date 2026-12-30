// Compatibility shim: the implementation now lives in
// translators/openaiToAnthropic/{content,params,responses,stream} and
// translators/finishReasons.ts. Exports preserved for existing importers.
export {
  anthropicResponseToOpenAI,
  openAIRequestToAnthropic,
  streamAnthropicToOpenAISSE,
  mapAnthropicStopReason,
} from "./openaiToAnthropic/index.js";
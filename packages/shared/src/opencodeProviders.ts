// Generated from OpenCode CLI v2.0 provider catalog (models.opencode.ai/experimental/v2.0/api.json)
// Pure OpenAI-compatible and Anthropic-compatible providers only (excluding copilot, cloudflare, nvidia, and custom-auth/SDK providers).

export interface OpenCodeProviderEntry {
  id: string;
  name: string;
  type: "openai-compatible" | "anthropic";
  defaultUrl: string;
  keyEnvKeys: string[];
}

export const OPENCODE_CATALOG_PROVIDERS: OpenCodeProviderEntry[] = [
  {
    "id": "302ai",
    "name": "302.AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.302.ai/v1",
    "keyEnvKeys": [
      "302AI_API_KEY"
    ]
  },
  {
    "id": "abacus",
    "name": "Abacus",
    "type": "openai-compatible",
    "defaultUrl": "https://routellm.abacus.ai/v1",
    "keyEnvKeys": [
      "ABACUS_API_KEY"
    ]
  },
  {
    "id": "abliteratedllm",
    "name": "AbliteratedLLM",
    "type": "openai-compatible",
    "defaultUrl": "https://api.abliteratedllm.dev/v1",
    "keyEnvKeys": [
      "ABLITERATEDLLM_API_KEY"
    ]
  },
  {
    "id": "abliteration-ai",
    "name": "abliteration.ai",
    "type": "openai-compatible",
    "defaultUrl": "https://api.abliteration.ai/v1",
    "keyEnvKeys": [
      "ABLIT_KEY"
    ]
  },
  {
    "id": "above",
    "name": "above.dev",
    "type": "openai-compatible",
    "defaultUrl": "https://api.above.dev/v1",
    "keyEnvKeys": [
      "ABOVE_API_KEY"
    ]
  },
  {
    "id": "adaption",
    "name": "Adaption",
    "type": "openai-compatible",
    "defaultUrl": "https://api.prod.adaptionlabs.ai/api/v1",
    "keyEnvKeys": [
      "ADAPTION_API_KEY"
    ]
  },
  {
    "id": "adzuki",
    "name": "Adzuki AI",
    "type": "openai-compatible",
    "defaultUrl": "https://adzukiai.com/v1",
    "keyEnvKeys": [
      "ADZUKI_API_KEY"
    ]
  },
  {
    "id": "agnes",
    "name": "Agnes AI",
    "type": "openai-compatible",
    "defaultUrl": "https://apihub.agnes-ai.com/v1",
    "keyEnvKeys": [
      "AGNES_API_KEY"
    ]
  },
  {
    "id": "ai-router",
    "name": "AI-ROUTER",
    "type": "openai-compatible",
    "defaultUrl": "https://api.ai-router.dev/v1",
    "keyEnvKeys": [
      "AI_ROUTER_API_KEY"
    ]
  },
  {
    "id": "aiand",
    "name": "ai&",
    "type": "openai-compatible",
    "defaultUrl": "https://api.aiand.com/v1",
    "keyEnvKeys": [
      "AIAND_API_KEY"
    ]
  },
  {
    "id": "aigrow",
    "name": "AIGROW",
    "type": "openai-compatible",
    "defaultUrl": "https://aigrow.gg/v1",
    "keyEnvKeys": [
      "AIGROW_API_KEY"
    ]
  },
  {
    "id": "aimlapi",
    "name": "AI/ML API",
    "type": "openai-compatible",
    "defaultUrl": "https://api.aimlapi.com/v1",
    "keyEnvKeys": [
      "AIMLAPI_API_KEY"
    ]
  },
  {
    "id": "ainetcafe",
    "name": "ainetcafe",
    "type": "openai-compatible",
    "defaultUrl": "https://microquickjs.com/v1",
    "keyEnvKeys": [
      "AINETCAFE_API_KEY"
    ]
  },
  {
    "id": "aipg",
    "name": "AI Power Grid",
    "type": "openai-compatible",
    "defaultUrl": "https://api.aipowergrid.io/v1",
    "keyEnvKeys": [
      "AIPG_API_KEY"
    ]
  },
  {
    "id": "aistupidlevel",
    "name": "AI Stupid Level",
    "type": "openai-compatible",
    "defaultUrl": "https://aistupidlevel.info/v1",
    "keyEnvKeys": [
      "AISTUPIDLEVEL_API_KEY"
    ]
  },
  {
    "id": "aixy",
    "name": "Aixy",
    "type": "openai-compatible",
    "defaultUrl": "https://api.aixy-gateway.com/v1",
    "keyEnvKeys": [
      "AIXY_API_KEY"
    ]
  },
  {
    "id": "aki-io",
    "name": "AKI.IO",
    "type": "openai-compatible",
    "defaultUrl": "https://aki.io/openai/v1",
    "keyEnvKeys": [
      "AKI_IO_API_KEY"
    ]
  },
  {
    "id": "alibaba",
    "name": "Alibaba",
    "type": "openai-compatible",
    "defaultUrl": "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    "keyEnvKeys": [
      "DASHSCOPE_API_KEY"
    ]
  },
  {
    "id": "alibaba-cn",
    "name": "Alibaba (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
    "keyEnvKeys": [
      "DASHSCOPE_API_KEY"
    ]
  },
  {
    "id": "alibaba-coding-plan",
    "name": "Alibaba Coding Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://coding-intl.dashscope.aliyuncs.com/v1",
    "keyEnvKeys": [
      "ALIBABA_CODING_PLAN_API_KEY"
    ]
  },
  {
    "id": "alibaba-coding-plan-cn",
    "name": "Alibaba Coding Plan (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://coding.dashscope.aliyuncs.com/v1",
    "keyEnvKeys": [
      "ALIBABA_CODING_PLAN_API_KEY"
    ]
  },
  {
    "id": "alibaba-token-plan",
    "name": "Alibaba Token Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://token-plan.maas.qwencloudapi.com/compatible-mode/v1",
    "keyEnvKeys": [
      "ALIBABA_TOKEN_PLAN_API_KEY"
    ]
  },
  {
    "id": "alibaba-token-plan-cn",
    "name": "Alibaba Token Plan (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1",
    "keyEnvKeys": [
      "ALIBABA_TOKEN_PLAN_API_KEY"
    ]
  },
  {
    "id": "ambient",
    "name": "Ambient",
    "type": "openai-compatible",
    "defaultUrl": "https://api.ambient.xyz/v1",
    "keyEnvKeys": [
      "AMBIENT_API_KEY"
    ]
  },
  {
    "id": "amd",
    "name": "AMD Token Factory (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://developer.amd.com.cn/radeon/api/v1",
    "keyEnvKeys": [
      "AMD_API_KEY"
    ]
  },
  {
    "id": "amd-tokenlab",
    "name": "AMD Token Lab (Global)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.tokenlab.amd.com/v1",
    "keyEnvKeys": [
      "AMD_TOKENLAB_API_KEY"
    ]
  },
  {
    "id": "anonrouter",
    "name": "AnonRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.anonrouter.ai/v1",
    "keyEnvKeys": [
      "ANONROUTER_API_KEY"
    ]
  },
  {
    "id": "anyapi",
    "name": "AnyAPI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.anyapi.ai/v1",
    "keyEnvKeys": [
      "ANYAPI_API_KEY"
    ]
  },
  {
    "id": "apiko",
    "name": "APIKO",
    "type": "openai-compatible",
    "defaultUrl": "https://api.apiko.app/v1",
    "keyEnvKeys": [
      "APIKO_API_KEY"
    ]
  },
  {
    "id": "arcee",
    "name": "Arcee",
    "type": "openai-compatible",
    "defaultUrl": "https://api.arcee.ai/api/v1",
    "keyEnvKeys": [
      "ARCEE_API_KEY"
    ]
  },
  {
    "id": "augure",
    "name": "Augure",
    "type": "openai-compatible",
    "defaultUrl": "https://api.augureai.ca/v1",
    "keyEnvKeys": [
      "AUGURE_API_KEY"
    ]
  },
  {
    "id": "auriko",
    "name": "Auriko",
    "type": "openai-compatible",
    "defaultUrl": "https://api.auriko.ai/v1",
    "keyEnvKeys": [
      "AURIKO_API_KEY"
    ]
  },
  {
    "id": "autarcho",
    "name": "Autarcho",
    "type": "openai-compatible",
    "defaultUrl": "https://api.autarcho.com/v1",
    "keyEnvKeys": [
      "AUTARCHO_API_KEY"
    ]
  },
  {
    "id": "bailing",
    "name": "Bailing",
    "type": "openai-compatible",
    "defaultUrl": "https://api.ant-ling.com/v1",
    "keyEnvKeys": [
      "BAILING_API_TOKEN"
    ]
  },
  {
    "id": "baseten",
    "name": "Baseten",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.baseten.co/v1",
    "keyEnvKeys": [
      "BASETEN_API_KEY"
    ]
  },
  {
    "id": "bee",
    "name": "Bee by HEOSSI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.bee.heossi.com/bee",
    "keyEnvKeys": [
      "BEE_API_KEY"
    ]
  },
  {
    "id": "berget",
    "name": "Berget.AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.berget.ai/v1",
    "keyEnvKeys": [
      "BERGET_API_KEY"
    ]
  },
  {
    "id": "blueclaw",
    "name": "Blue Claw",
    "type": "openai-compatible",
    "defaultUrl": "https://openai.blueclaw.network/v1",
    "keyEnvKeys": [
      "BLUECLAW_API_KEY"
    ]
  },
  {
    "id": "bothub",
    "name": "Bothub",
    "type": "openai-compatible",
    "defaultUrl": "https://openai.bothub.ru/v1",
    "keyEnvKeys": [
      "BOTHUB_API_KEY"
    ]
  },
  {
    "id": "boundless",
    "name": "Boundless",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inference.boundless.network/v1",
    "keyEnvKeys": [
      "BOUNDLESS_API_KEY"
    ]
  },
  {
    "id": "bumo",
    "name": "Bumo Router",
    "type": "openai-compatible",
    "defaultUrl": "https://router.bumo.ai/v1",
    "keyEnvKeys": [
      "BUMO_API_KEY"
    ]
  },
  {
    "id": "byteplus",
    "name": "BytePlus ModelArk",
    "type": "openai-compatible",
    "defaultUrl": "https://ark.ap-southeast.bytepluses.com/api/v3",
    "keyEnvKeys": [
      "BYTEPLUS_API_KEY"
    ]
  },
  {
    "id": "cedarllm",
    "name": "CedarLLM",
    "type": "openai-compatible",
    "defaultUrl": "https://api.cedarllm.com/v1",
    "keyEnvKeys": [
      "CEDARLLM_API_KEY"
    ]
  },
  {
    "id": "cerebras",
    "name": "Cerebras",
    "type": "openai-compatible",
    "defaultUrl": "https://api.cerebras.ai/v1",
    "keyEnvKeys": [
      "CEREBRAS_API_KEY"
    ]
  },
  {
    "id": "cheapaimodel",
    "name": "cheapaimodel",
    "type": "openai-compatible",
    "defaultUrl": "https://api.cheapaimodel.ai/v1",
    "keyEnvKeys": [
      "CHEAPAIMODEL_API_KEY"
    ]
  },
  {
    "id": "cheapest-token",
    "name": "CheapestToken",
    "type": "openai-compatible",
    "defaultUrl": "https://api.cheapest-token.com/v1",
    "keyEnvKeys": [
      "CHEAPEST_TOKEN_API_KEY"
    ]
  },
  {
    "id": "cheapllm",
    "name": "cheapllm.shop",
    "type": "openai-compatible",
    "defaultUrl": "https://cheapllm.shop/v1",
    "keyEnvKeys": [
      "CHEAPLLM_API_KEY"
    ]
  },
  {
    "id": "chutes",
    "name": "Chutes",
    "type": "openai-compatible",
    "defaultUrl": "https://llm.chutes.ai/v1",
    "keyEnvKeys": [
      "CHUTES_API_KEY"
    ]
  },
  {
    "id": "claudinio",
    "name": "Claudinio",
    "type": "openai-compatible",
    "defaultUrl": "https://api.claudin.io/v1",
    "keyEnvKeys": [
      "CLAUDINIO_API_KEY"
    ]
  },
  {
    "id": "cline-pass",
    "name": "ClinePass",
    "type": "openai-compatible",
    "defaultUrl": "https://api.cline.bot/api/v1",
    "keyEnvKeys": [
      "CLINE_API_KEY"
    ]
  },
  {
    "id": "cloudcode",
    "name": "CloudCode.ONE",
    "type": "openai-compatible",
    "defaultUrl": "https://api.cloudcode.one/v1",
    "keyEnvKeys": [
      "CLOUDCODE_API_KEY"
    ]
  },
  {
    "id": "cloudferro-sherlock",
    "name": "CloudFerro Sherlock",
    "type": "openai-compatible",
    "defaultUrl": "https://api-sherlock.cloudferro.com/openai/v1",
    "keyEnvKeys": [
      "CLOUDFERRO_SHERLOCK_API_KEY"
    ]
  },
  {
    "id": "cohere",
    "name": "Cohere",
    "type": "openai-compatible",
    "defaultUrl": "https://api.cohere.ai/compatibility/v1",
    "keyEnvKeys": [
      "COHERE_API_KEY"
    ]
  },
  {
    "id": "commandcode",
    "name": "CommandCode",
    "type": "openai-compatible",
    "defaultUrl": "https://api.commandcode.ai/provider/v1",
    "keyEnvKeys": [
      "CMD_API_KEY"
    ]
  },
  {
    "id": "concentrate",
    "name": "Concentrate",
    "type": "anthropic",
    "defaultUrl": "https://api.concentrate.ai",
    "keyEnvKeys": [
      "CONCENTRATE_API_KEY"
    ]
  },
  {
    "id": "confidential-ai",
    "name": "Confidential AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.confidential.ai/v1",
    "keyEnvKeys": [
      "CONFIDENTIAL_API_KEY"
    ]
  },
  {
    "id": "coralbricks",
    "name": "CoralBricks",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.coralbricks.ai/v1",
    "keyEnvKeys": [
      "CORAL_API_KEY"
    ]
  },
  {
    "id": "cortecs",
    "name": "Cortecs",
    "type": "openai-compatible",
    "defaultUrl": "https://api.cortecs.ai/v1",
    "keyEnvKeys": [
      "CORTECS_API_KEY"
    ]
  },
  {
    "id": "crossmodel",
    "name": "CrossModel",
    "type": "openai-compatible",
    "defaultUrl": "https://api.crossmodel.ai/v1",
    "keyEnvKeys": [
      "CROSSMODEL_API_KEY"
    ]
  },
  {
    "id": "crusoe",
    "name": "Crusoe",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inference.crusoecloud.com/v1",
    "keyEnvKeys": [
      "CRUSOE_API_KEY"
    ]
  },
  {
    "id": "daoxe",
    "name": "DaoXE",
    "type": "openai-compatible",
    "defaultUrl": "https://daoxe.com/v1",
    "keyEnvKeys": [
      "DAOXE_API_KEY"
    ]
  },
  {
    "id": "deepinfra",
    "name": "Deep Infra",
    "type": "openai-compatible",
    "defaultUrl": "https://api.deepinfra.com/v1/openai",
    "keyEnvKeys": [
      "DEEPINFRA_API_KEY"
    ]
  },
  {
    "id": "digitalocean",
    "name": "DigitalOcean",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.do-ai.run/v1",
    "keyEnvKeys": [
      "DIGITALOCEAN_ACCESS_TOKEN"
    ]
  },
  {
    "id": "dinference",
    "name": "DInference",
    "type": "openai-compatible",
    "defaultUrl": "https://api.dinference.com/v1",
    "keyEnvKeys": [
      "DINFERENCE_API_KEY"
    ]
  },
  {
    "id": "dothoosh",
    "name": "DotHoosh",
    "type": "openai-compatible",
    "defaultUrl": "https://gateway.dothoosh.com/v1",
    "keyEnvKeys": [
      "DOTHOOSH_API_KEY"
    ]
  },
  {
    "id": "doubleword",
    "name": "Doubleword",
    "type": "openai-compatible",
    "defaultUrl": "https://api.doubleword.ai/v1",
    "keyEnvKeys": [
      "DOUBLEWORD_API_KEY"
    ]
  },
  {
    "id": "drun",
    "name": "D.Run (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://chat.d.run/v1",
    "keyEnvKeys": [
      "DRUN_API_KEY"
    ]
  },
  {
    "id": "ebcloud",
    "name": "EBCloud",
    "type": "openai-compatible",
    "defaultUrl": "https://maas-api.ebcloud.com/v1",
    "keyEnvKeys": [
      "EBCLOUD_API_KEY"
    ]
  },
  {
    "id": "echo",
    "name": "Echo",
    "type": "openai-compatible",
    "defaultUrl": "https://echo.tracerml.ai/v1",
    "keyEnvKeys": [
      "ECHO_API_KEY"
    ]
  },
  {
    "id": "edenai",
    "name": "Eden AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.edenai.run/v3",
    "keyEnvKeys": [
      "EDENAI_API_KEY"
    ]
  },
  {
    "id": "empiriolabs",
    "name": "EmpirioLabs AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.empiriolabs.ai/v1",
    "keyEnvKeys": [
      "EMPIRIOLABS_API_KEY"
    ]
  },
  {
    "id": "engy",
    "name": "engy",
    "type": "openai-compatible",
    "defaultUrl": "https://api.engy.ai/v1",
    "keyEnvKeys": [
      "ENGY_API_KEY"
    ]
  },
  {
    "id": "entrim",
    "name": "Entrim",
    "type": "openai-compatible",
    "defaultUrl": "https://api.entrim.ai/v1",
    "keyEnvKeys": [
      "ENTRIM_API_KEY"
    ]
  },
  {
    "id": "evroc",
    "name": "evroc",
    "type": "openai-compatible",
    "defaultUrl": "https://models.think.evroc.com/v1",
    "keyEnvKeys": [
      "EVROC_API_KEY"
    ]
  },
  {
    "id": "ezkielyna",
    "name": "Ezkielyna",
    "type": "openai-compatible",
    "defaultUrl": "https://api.ezkielyna.store/v1",
    "keyEnvKeys": [
      "EZKIELYNA_API_KEY"
    ]
  },
  {
    "id": "fastrouter",
    "name": "FastRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://go.fastrouter.ai/api/v1",
    "keyEnvKeys": [
      "FASTROUTER_API_KEY"
    ]
  },
  {
    "id": "fiftyx",
    "name": "50X",
    "type": "openai-compatible",
    "defaultUrl": "https://api.ai.50x.energy/v1",
    "keyEnvKeys": [
      "FIFTYX_API_KEY"
    ]
  },
  {
    "id": "fireworks-ai",
    "name": "Fireworks AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.fireworks.ai/inference/v1",
    "keyEnvKeys": [
      "FIREWORKS_API_KEY"
    ]
  },
  {
    "id": "fortytwo",
    "name": "Fortytwo",
    "type": "openai-compatible",
    "defaultUrl": "https://api.fortytwo.network/v1",
    "keyEnvKeys": [
      "FORTYTWO_API_KEY"
    ]
  },
  {
    "id": "freemodel",
    "name": "FreeModel",
    "type": "anthropic",
    "defaultUrl": "https://cc.freemodel.dev",
    "keyEnvKeys": [
      "FREEMODEL_API_KEY"
    ]
  },
  {
    "id": "frequency",
    "name": "Frequency",
    "type": "openai-compatible",
    "defaultUrl": "https://llm.scalefrequency.com/v2",
    "keyEnvKeys": [
      "FREQUENCY_API_KEY"
    ]
  },
  {
    "id": "friendli",
    "name": "Friendli",
    "type": "openai-compatible",
    "defaultUrl": "https://api.friendli.ai/serverless/v1",
    "keyEnvKeys": [
      "FRIENDLI_TOKEN"
    ]
  },
  {
    "id": "frogbot",
    "name": "FrogBot",
    "type": "openai-compatible",
    "defaultUrl": "https://app.frogbot.ai/api/v1",
    "keyEnvKeys": [
      "FROGBOT_API_KEY"
    ]
  },
  {
    "id": "gisoo",
    "name": "Gisoo",
    "type": "openai-compatible",
    "defaultUrl": "https://gisoo.pro/api/v1",
    "keyEnvKeys": [
      "GISOO_API_KEY"
    ]
  },
  {
    "id": "gmicloud",
    "name": "GMI Cloud",
    "type": "openai-compatible",
    "defaultUrl": "https://api.gmi-serving.com/v1",
    "keyEnvKeys": [
      "GMICLOUD_API_KEY"
    ]
  },
  {
    "id": "gnani",
    "name": "Gnani AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.vachana.ai/v1",
    "keyEnvKeys": [
      "GNANI_API_KEY"
    ]
  },
  {
    "id": "graphn",
    "name": "GraphN",
    "type": "openai-compatible",
    "defaultUrl": "https://model.graphn.ai/v1",
    "keyEnvKeys": [
      "GRAPHN_API_KEY"
    ]
  },
  {
    "id": "greenpt",
    "name": "GreenPT",
    "type": "openai-compatible",
    "defaultUrl": "https://api.greenpt.ai/v1",
    "keyEnvKeys": [
      "GREENPT_API_KEY"
    ]
  },
  {
    "id": "helicone",
    "name": "Helicone",
    "type": "openai-compatible",
    "defaultUrl": "https://ai-gateway.helicone.ai/v1",
    "keyEnvKeys": [
      "HELICONE_API_KEY"
    ]
  },
  {
    "id": "hetzner",
    "name": "Hetzner",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.hetzner.com/v1",
    "keyEnvKeys": [
      "HETZNER_API_KEY"
    ]
  },
  {
    "id": "hopper",
    "name": "Hopper",
    "type": "openai-compatible",
    "defaultUrl": "https://api.withhopper.com/v1",
    "keyEnvKeys": [
      "HOPPER_API_KEY"
    ]
  },
  {
    "id": "hostinger-router",
    "name": "Hostinger Router",
    "type": "openai-compatible",
    "defaultUrl": "https://router.hostinger.com/v1",
    "keyEnvKeys": [
      "HOSTINGER_ROUTER_API_KEY"
    ]
  },
  {
    "id": "hpc-ai",
    "name": "HPC-AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.hpc-ai.com/inference/v1",
    "keyEnvKeys": [
      "HPC_AI_API_KEY"
    ]
  },
  {
    "id": "huawei-maas",
    "name": "Huawei Cloud MAAS",
    "type": "openai-compatible",
    "defaultUrl": "https://api.modelarts-maas.com/openai/v1",
    "keyEnvKeys": [
      "MAAS_API_KEY"
    ]
  },
  {
    "id": "hubris",
    "name": "Hubris",
    "type": "openai-compatible",
    "defaultUrl": "https://api.hubris.pw/v1",
    "keyEnvKeys": [
      "HUBRIS_API_KEY"
    ]
  },
  {
    "id": "humain",
    "name": "HUMAIN",
    "type": "openai-compatible",
    "defaultUrl": "https://api.node.humainaic.com/v1",
    "keyEnvKeys": [
      "HUMAIN_API_KEY"
    ]
  },
  {
    "id": "hyper",
    "name": "Charm Hyper",
    "type": "openai-compatible",
    "defaultUrl": "https://hyper.charm.land/v1",
    "keyEnvKeys": [
      "HYPER_API_KEY"
    ]
  },
  {
    "id": "impossibl",
    "name": "Impossibl",
    "type": "openai-compatible",
    "defaultUrl": "https://api.impossibl.com/v1",
    "keyEnvKeys": [
      "IMPOSSIBL_API_KEY"
    ]
  },
  {
    "id": "inception",
    "name": "Inception",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inceptionlabs.ai/v1",
    "keyEnvKeys": [
      "INCEPTION_API_KEY"
    ]
  },
  {
    "id": "inceptron",
    "name": "Inceptron",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inceptron.io/v1",
    "keyEnvKeys": [
      "INCEPTRON_API_KEY"
    ]
  },
  {
    "id": "inco",
    "name": "Inco",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inco.ai/v1",
    "keyEnvKeys": [
      "INCO_API_KEY"
    ]
  },
  {
    "id": "inferall",
    "name": "InferAll",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inferall.ai/v1",
    "keyEnvKeys": [
      "INFERALL_API_KEY"
    ]
  },
  {
    "id": "inference",
    "name": "Inference",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inference.net/v1",
    "keyEnvKeys": [
      "INFERENCE_API_KEY"
    ]
  },
  {
    "id": "inference-coop",
    "name": "Inference Cooperative",
    "type": "openai-compatible",
    "defaultUrl": "https://gateway.inference.coop/v1",
    "keyEnvKeys": [
      "INFERENCE_COOP_API_KEY"
    ]
  },
  {
    "id": "inferenceapis",
    "name": "Inference APIs",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inferenceapis.com/v1",
    "keyEnvKeys": [
      "INFERENCEAPIS_API_KEY"
    ]
  },
  {
    "id": "inferris",
    "name": "Inferris",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inferris.ai/v1",
    "keyEnvKeys": [
      "INFERRIS_API_KEY"
    ]
  },
  {
    "id": "infersia",
    "name": "Infersia",
    "type": "openai-compatible",
    "defaultUrl": "https://api.infersia.com/v1",
    "keyEnvKeys": [
      "INFERSIA_API_KEY"
    ]
  },
  {
    "id": "inferx",
    "name": "InferX",
    "type": "openai-compatible",
    "defaultUrl": "https://model.inferx.net/endpoints/v1",
    "keyEnvKeys": [
      "INFERX_API_KEY"
    ]
  },
  {
    "id": "io-net",
    "name": "IO.NET",
    "type": "openai-compatible",
    "defaultUrl": "https://api.intelligence.io.solutions/api/v1",
    "keyEnvKeys": [
      "IOINTELLIGENCE_API_KEY"
    ]
  },
  {
    "id": "isoquant",
    "name": "Isoquant",
    "type": "openai-compatible",
    "defaultUrl": "https://api.isoquant.ai/v1",
    "keyEnvKeys": [
      "ISOQUANT_API_KEY"
    ]
  },
  {
    "id": "iteracompute",
    "name": "IteraCompute",
    "type": "openai-compatible",
    "defaultUrl": "https://api.iteracompute.com/v1",
    "keyEnvKeys": [
      "ITERACOMPUTE_API_KEY"
    ]
  },
  {
    "id": "jalapeno",
    "name": "Jalapeno Cloud",
    "type": "openai-compatible",
    "defaultUrl": "https://api.jalapeno-cloud.ai/v1",
    "keyEnvKeys": [
      "JALAPENO_API_KEY"
    ]
  },
  {
    "id": "jiekou",
    "name": "Jiekou.AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.jiekou.ai/openai",
    "keyEnvKeys": [
      "JIEKOU_API_KEY"
    ]
  },
  {
    "id": "joingonka",
    "name": "JoinGonka",
    "type": "openai-compatible",
    "defaultUrl": "https://gate.joingonka.ai/v1",
    "keyEnvKeys": [
      "JOINGONKA_API_KEY"
    ]
  },
  {
    "id": "jzstoken",
    "name": "JZSTOKEN",
    "type": "openai-compatible",
    "defaultUrl": "https://jzstoken.com/api/v1",
    "keyEnvKeys": [
      "JZSTOKEN_API_KEY"
    ]
  },
  {
    "id": "keln",
    "name": "Keln",
    "type": "openai-compatible",
    "defaultUrl": "https://api.keln.ai/v1",
    "keyEnvKeys": [
      "KELN_API_KEY"
    ]
  },
  {
    "id": "kenari",
    "name": "Kenari",
    "type": "openai-compatible",
    "defaultUrl": "https://kenari.id/v1",
    "keyEnvKeys": [
      "KENARI_API_KEY"
    ]
  },
  {
    "id": "kimchi",
    "name": "Kimchi Inference",
    "type": "openai-compatible",
    "defaultUrl": "https://llm.kimchi.dev/openai/v1",
    "keyEnvKeys": [
      "KIMCHI_API_KEY"
    ]
  },
  {
    "id": "kimi-code-plan-cn",
    "name": "Kimi For Coding (kimi.com)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.kimi.com/coding/v1",
    "keyEnvKeys": [
      "KIMI_API_KEY"
    ]
  },
  {
    "id": "kimi-code-plan-global",
    "name": "Kimi For Coding (kimi.ai)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.kimi.ai/coding/v1",
    "keyEnvKeys": [
      "KIMI_API_KEY"
    ]
  },
  {
    "id": "kitani",
    "name": "Kitani",
    "type": "openai-compatible",
    "defaultUrl": "https://api.kitani.ai/v1",
    "keyEnvKeys": [
      "KITANI_API_KEY"
    ]
  },
  {
    "id": "klavo",
    "name": "Klavo AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.klavo.ru/v1",
    "keyEnvKeys": [
      "KLAVO_API_KEY"
    ]
  },
  {
    "id": "klokintegration",
    "name": "klokintegration.se",
    "type": "openai-compatible",
    "defaultUrl": "https://api-gw.klok.ipaas.se/proxy/kloker-key/v1",
    "keyEnvKeys": [
      "KLOKINTEGRATION_API_KEY"
    ]
  },
  {
    "id": "korouter",
    "name": "KoRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://korouter.ai/v1",
    "keyEnvKeys": [
      "KOROUTER_API_KEY"
    ]
  },
  {
    "id": "kosmik",
    "name": "Kosmik Compute",
    "type": "openai-compatible",
    "defaultUrl": "https://api.koscompute.com/v1",
    "keyEnvKeys": [
      "KOSMIK_API_KEY"
    ]
  },
  {
    "id": "kuae-cloud-coding-plan",
    "name": "KUAE Cloud Coding Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://coding-plan-endpoint.kuaecloud.net/v1",
    "keyEnvKeys": [
      "KUAE_API_KEY"
    ]
  },
  {
    "id": "kunavo",
    "name": "Kunavo",
    "type": "openai-compatible",
    "defaultUrl": "https://api.kunavo.com/v1",
    "keyEnvKeys": [
      "KUNAVO_API_KEY"
    ]
  },
  {
    "id": "liquid",
    "name": "Architect Inference",
    "type": "openai-compatible",
    "defaultUrl": "https://router.inference.ai.exchange/v1",
    "keyEnvKeys": [
      "LIQUID_API_KEY"
    ]
  },
  {
    "id": "lithosai",
    "name": "LithosAI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.lithosai.cloud/v1",
    "keyEnvKeys": [
      "LITHOSAI_API_KEY"
    ]
  },
  {
    "id": "llmgateway",
    "name": "DevPass (LLM Gateway)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.llmgateway.io/v1",
    "keyEnvKeys": [
      "LLMGATEWAY_API_KEY"
    ]
  },
  {
    "id": "llmgateway-providers",
    "name": "LLM Gateway",
    "type": "openai-compatible",
    "defaultUrl": "https://api.llmgateway.io/v1",
    "keyEnvKeys": [
      "LLMGATEWAY_API_KEY"
    ]
  },
  {
    "id": "llmtr",
    "name": "LLMTR",
    "type": "openai-compatible",
    "defaultUrl": "https://llmtr.com/v1",
    "keyEnvKeys": [
      "LLMTR_API_KEY"
    ]
  },
  {
    "id": "logits",
    "name": "Logits",
    "type": "openai-compatible",
    "defaultUrl": "https://api.logits.com/v1",
    "keyEnvKeys": [
      "LOGITS_API_KEY"
    ]
  },
  {
    "id": "longcat",
    "name": "LongCat",
    "type": "openai-compatible",
    "defaultUrl": "https://api.longcat.chat/openai",
    "keyEnvKeys": [
      "LONGCAT_API_KEY"
    ]
  },
  {
    "id": "lowrouter",
    "name": "LowRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.lowrouter.ai/v1",
    "keyEnvKeys": [
      "LOWROUTER_API_KEY"
    ]
  },
  {
    "id": "lucidquery",
    "name": "LucidQuery",
    "type": "openai-compatible",
    "defaultUrl": "https://api.lucidquery.com/v1",
    "keyEnvKeys": [
      "LUCIDQUERY_API_KEY"
    ]
  },
  {
    "id": "lyceum",
    "name": "Lyceum",
    "type": "openai-compatible",
    "defaultUrl": "https://api.lyceum.technology/openai/v1",
    "keyEnvKeys": [
      "LYCEUM_API_KEY"
    ]
  },
  {
    "id": "mallard",
    "name": "Mallard AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.mallardai.co.uk/v1",
    "keyEnvKeys": [
      "MALLARD_API_KEY"
    ]
  },
  {
    "id": "meganova",
    "name": "Meganova",
    "type": "openai-compatible",
    "defaultUrl": "https://api.meganova.ai/v1",
    "keyEnvKeys": [
      "MEGANOVA_API_KEY"
    ]
  },
  {
    "id": "melious",
    "name": "Melious",
    "type": "openai-compatible",
    "defaultUrl": "https://api.melious.ai/v1",
    "keyEnvKeys": [
      "MELIOUS_API_KEY"
    ]
  },
  {
    "id": "meragpt",
    "name": "meraGPT",
    "type": "openai-compatible",
    "defaultUrl": "https://meragpt.com/v1",
    "keyEnvKeys": [
      "MERAGPT_API_KEY"
    ]
  },
  {
    "id": "meta",
    "name": "Meta",
    "type": "openai-compatible",
    "defaultUrl": "https://api.meta.ai/v1",
    "keyEnvKeys": [
      "META_MODEL_API_KEY"
    ]
  },
  {
    "id": "minimax",
    "name": "MiniMax (minimax.io)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.minimax.io/v1",
    "keyEnvKeys": [
      "MINIMAX_API_KEY"
    ]
  },
  {
    "id": "minimax-cn",
    "name": "MiniMax (minimax.cn)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.minimax.cn/v1",
    "keyEnvKeys": [
      "MINIMAX_API_KEY"
    ]
  },
  {
    "id": "minimax-cn-coding-plan",
    "name": "MiniMax Token Plan (minimax.cn)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.minimax.cn/v1",
    "keyEnvKeys": [
      "MINIMAX_API_KEY"
    ]
  },
  {
    "id": "minimax-coding-plan",
    "name": "MiniMax Token Plan (minimax.io)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.minimax.io/v1",
    "keyEnvKeys": [
      "MINIMAX_API_KEY"
    ]
  },
  {
    "id": "mixlayer",
    "name": "Mixlayer",
    "type": "openai-compatible",
    "defaultUrl": "https://models.mixlayer.ai/v1",
    "keyEnvKeys": [
      "MIXLAYER_API_KEY"
    ]
  },
  {
    "id": "moark",
    "name": "Moark",
    "type": "openai-compatible",
    "defaultUrl": "https://moark.com/v1",
    "keyEnvKeys": [
      "MOARK_API_KEY"
    ]
  },
  {
    "id": "modal",
    "name": "Modal",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.us-west.modal.direct/v1",
    "keyEnvKeys": [
      "MODAL_PROXY_TOKEN"
    ]
  },
  {
    "id": "model-oracle-ai",
    "name": "Model Oracle AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.modeloracle.com/api/v1",
    "keyEnvKeys": [
      "MODEL_ORACLE_API_KEY"
    ]
  },
  {
    "id": "modelis",
    "name": "Modelis",
    "type": "openai-compatible",
    "defaultUrl": "https://modelishub.com/v1",
    "keyEnvKeys": [
      "MODELIS_API_KEY"
    ]
  },
  {
    "id": "modelscope",
    "name": "ModelScope",
    "type": "openai-compatible",
    "defaultUrl": "https://api-inference.modelscope.cn/v1",
    "keyEnvKeys": [
      "MODELSCOPE_API_KEY"
    ]
  },
  {
    "id": "modular",
    "name": "Modular",
    "type": "openai-compatible",
    "defaultUrl": "https://api.modular.com/v1",
    "keyEnvKeys": [
      "MODULAR_API_KEY"
    ]
  },
  {
    "id": "moneo",
    "name": "Moneo",
    "type": "openai-compatible",
    "defaultUrl": "https://api.moneo.one/v1",
    "keyEnvKeys": [
      "MONEO_API_KEY"
    ]
  },
  {
    "id": "moonshotai",
    "name": "Moonshot AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.moonshot.ai/v1",
    "keyEnvKeys": [
      "MOONSHOT_API_KEY"
    ]
  },
  {
    "id": "moonshotai-cn",
    "name": "Moonshot AI (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.moonshot.cn/v1",
    "keyEnvKeys": [
      "MOONSHOT_API_KEY"
    ]
  },
  {
    "id": "morph",
    "name": "Morph",
    "type": "openai-compatible",
    "defaultUrl": "https://api.morphllm.com/v1",
    "keyEnvKeys": [
      "MORPH_API_KEY"
    ]
  },
  {
    "id": "munito",
    "name": "Munito AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.munito.ai/inference/v1",
    "keyEnvKeys": [
      "MUNITO_API_KEY"
    ]
  },
  {
    "id": "munito-eu",
    "name": "Munito AI (EU)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.eu.munito.ai/inference/v1",
    "keyEnvKeys": [
      "MUNITO_API_KEY"
    ]
  },
  {
    "id": "nan",
    "name": "NaN",
    "type": "openai-compatible",
    "defaultUrl": "https://api.nan.builders/v1",
    "keyEnvKeys": [
      "NAN_API_KEY"
    ]
  },
  {
    "id": "nano-gpt",
    "name": "NanoGPT",
    "type": "openai-compatible",
    "defaultUrl": "https://nano-gpt.com/api/v1",
    "keyEnvKeys": [
      "NANO_GPT_API_KEY"
    ]
  },
  {
    "id": "nearai",
    "name": "NEAR AI Cloud",
    "type": "openai-compatible",
    "defaultUrl": "https://cloud-api.near.ai/v1",
    "keyEnvKeys": [
      "NEARAI_API_KEY"
    ]
  },
  {
    "id": "nebius",
    "name": "Nebius Token Factory",
    "type": "openai-compatible",
    "defaultUrl": "https://api.tokenfactory.nebius.com/v1",
    "keyEnvKeys": [
      "NEBIUS_API_KEY"
    ]
  },
  {
    "id": "neuralwatt",
    "name": "Neuralwatt",
    "type": "openai-compatible",
    "defaultUrl": "https://api.neuralwatt.com/v1",
    "keyEnvKeys": [
      "NEURALWATT_API_KEY"
    ]
  },
  {
    "id": "nodecode",
    "name": "Nodecode",
    "type": "openai-compatible",
    "defaultUrl": "https://api.nodecode.ai/v1",
    "keyEnvKeys": [
      "NODECODE_API_KEY"
    ]
  },
  {
    "id": "nokeep",
    "name": "nokeep",
    "type": "openai-compatible",
    "defaultUrl": "https://nokeep.ai/v1",
    "keyEnvKeys": [
      "NOKEEP_API_KEY"
    ]
  },
  {
    "id": "nova",
    "name": "Nova",
    "type": "openai-compatible",
    "defaultUrl": "https://api.nova.amazon.com/v1",
    "keyEnvKeys": [
      "NOVA_API_KEY"
    ]
  },
  {
    "id": "novita-ai",
    "name": "Novita AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.novita.ai/openai",
    "keyEnvKeys": [
      "NOVITA_API_KEY"
    ]
  },
  {
    "id": "oathbreaker",
    "name": "Oathbreaker AI",
    "type": "openai-compatible",
    "defaultUrl": "https://oathbreaker.ai/v1",
    "keyEnvKeys": [
      "OATHBREAKER_API_KEY"
    ]
  },
  {
    "id": "obscurify",
    "name": "Obscurify.ai",
    "type": "openai-compatible",
    "defaultUrl": "https://obscurify.ai/v1",
    "keyEnvKeys": [
      "OBSCURIFY_API_KEY"
    ]
  },
  {
    "id": "oci",
    "name": "OCI Generative AI",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.generativeai.us-chicago-1.oci.oraclecloud.com/openai/v1",
    "keyEnvKeys": [
      "OCI_GENAI_API_KEY"
    ]
  },
  {
    "id": "ofox",
    "name": "Ofox",
    "type": "openai-compatible",
    "defaultUrl": "https://api.ofox.ai/v1",
    "keyEnvKeys": [
      "OFOX_API_KEY"
    ]
  },
  {
    "id": "ollama-cloud",
    "name": "Ollama Cloud",
    "type": "openai-compatible",
    "defaultUrl": "https://ollama.com/v1",
    "keyEnvKeys": [
      "OLLAMA_API_KEY"
    ]
  },
  {
    "id": "opencode-go",
    "name": "OpenCode Go",
    "type": "openai-compatible",
    "defaultUrl": "https://opencode.ai/inference/go/openai/v1",
    "keyEnvKeys": [
      "OPENCODE_API_KEY"
    ]
  },
  {
    "id": "openreason",
    "name": "OpenReason",
    "type": "openai-compatible",
    "defaultUrl": "https://api.openreason.app/v1",
    "keyEnvKeys": [
      "OPENREASON_API_KEY"
    ]
  },
  {
    "id": "opper",
    "name": "Opper",
    "type": "openai-compatible",
    "defaultUrl": "https://api.opper.ai/v3/compat",
    "keyEnvKeys": [
      "OPPER_API_KEY"
    ]
  },
  {
    "id": "orcarouter",
    "name": "OrcaRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.orcarouter.ai/v1",
    "keyEnvKeys": [
      "ORCAROUTER_API_KEY"
    ]
  },
  {
    "id": "outerlabs",
    "name": "Outer Labs",
    "type": "openai-compatible",
    "defaultUrl": "https://api.outerlabs.ai/v1",
    "keyEnvKeys": [
      "OUTERLABS_API_KEY"
    ]
  },
  {
    "id": "ovhcloud",
    "name": "OVHcloud AI Endpoints",
    "type": "openai-compatible",
    "defaultUrl": "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
    "keyEnvKeys": [
      "OVHCLOUD_API_KEY"
    ]
  },
  {
    "id": "paraloncloud",
    "name": "ParalonCloud",
    "type": "openai-compatible",
    "defaultUrl": "https://paraloncloud.com/v1",
    "keyEnvKeys": [
      "PARALONCLOUD_API_KEY"
    ]
  },
  {
    "id": "pareto",
    "name": "Pareto Inference",
    "type": "openai-compatible",
    "defaultUrl": "https://api.paretoinference.com/v1",
    "keyEnvKeys": [
      "PARETO_API_KEY"
    ]
  },
  {
    "id": "pendra",
    "name": "Pendra",
    "type": "openai-compatible",
    "defaultUrl": "https://api.pendra.ai/api/v1",
    "keyEnvKeys": [
      "PENDRA_API_KEY"
    ]
  },
  {
    "id": "perplexity",
    "name": "Perplexity",
    "type": "openai-compatible",
    "defaultUrl": "https://api.perplexity.ai",
    "keyEnvKeys": [
      "PERPLEXITY_API_KEY"
    ]
  },
  {
    "id": "phala",
    "name": "Phala",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.phala.com/v1",
    "keyEnvKeys": [
      "PHALA_AI_API_KEY"
    ]
  },
  {
    "id": "phase",
    "name": "Phase Router",
    "type": "openai-compatible",
    "defaultUrl": "https://router.phase.xyz/v1",
    "keyEnvKeys": [
      "PHASE_API_KEY"
    ]
  },
  {
    "id": "pioneer",
    "name": "Pioneer",
    "type": "openai-compatible",
    "defaultUrl": "https://api.fastino.ai/v1",
    "keyEnvKeys": [
      "PIONEER_API_KEY"
    ]
  },
  {
    "id": "poe",
    "name": "Poe",
    "type": "openai-compatible",
    "defaultUrl": "https://api.poe.com/v1",
    "keyEnvKeys": [
      "POE_API_KEY"
    ]
  },
  {
    "id": "poolside",
    "name": "Poolside",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.poolside.ai/v1",
    "keyEnvKeys": [
      "POOLSIDE_API_KEY"
    ]
  },
  {
    "id": "powerspring",
    "name": "Powerspring",
    "type": "openai-compatible",
    "defaultUrl": "https://api.powerspring.eu/v1",
    "keyEnvKeys": [
      "POWERSPRING_API_KEY"
    ]
  },
  {
    "id": "primalabs",
    "name": "PrimaLabs",
    "type": "openai-compatible",
    "defaultUrl": "https://api.primalabs.ai/v1",
    "keyEnvKeys": [
      "PRIMALABS_API_KEY"
    ]
  },
  {
    "id": "prime",
    "name": "Prime Inference",
    "type": "openai-compatible",
    "defaultUrl": "https://api.pinference.ai/api/v1",
    "keyEnvKeys": [
      "PRIME_API_KEY"
    ]
  },
  {
    "id": "proxystacks",
    "name": "ProxyStacks Relay",
    "type": "openai-compatible",
    "defaultUrl": "https://proxystacks.com/v1",
    "keyEnvKeys": [
      "RELAY_API_KEY"
    ]
  },
  {
    "id": "qihang-ai",
    "name": "QiHang",
    "type": "openai-compatible",
    "defaultUrl": "https://api.qhaigc.net/v1",
    "keyEnvKeys": [
      "QIHANG_API_KEY"
    ]
  },
  {
    "id": "qiniu-ai",
    "name": "Qiniu",
    "type": "openai-compatible",
    "defaultUrl": "https://api.qnaigc.com/v1",
    "keyEnvKeys": [
      "QINIU_API_KEY"
    ]
  },
  {
    "id": "rayline",
    "name": "Rayline",
    "type": "anthropic",
    "defaultUrl": "https://api.rayline.ai",
    "keyEnvKeys": [
      "RAYLINE_API_KEY"
    ]
  },
  {
    "id": "reflection",
    "name": "Reflection",
    "type": "openai-compatible",
    "defaultUrl": "https://api.reflection.ai/openai/v1",
    "keyEnvKeys": [
      "REFLECTION_API_KEY"
    ]
  },
  {
    "id": "refuseless",
    "name": "Refuseless",
    "type": "openai-compatible",
    "defaultUrl": "https://api.refuseless.com/v1",
    "keyEnvKeys": [
      "REFUSELESS_API_KEY"
    ]
  },
  {
    "id": "regolo-ai",
    "name": "Regolo AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.regolo.ai/v1",
    "keyEnvKeys": [
      "REGOLO_API_KEY"
    ]
  },
  {
    "id": "requesty",
    "name": "Requesty",
    "type": "openai-compatible",
    "defaultUrl": "https://router.requesty.ai/v1",
    "keyEnvKeys": [
      "REQUESTY_API_KEY"
    ]
  },
  {
    "id": "respan",
    "name": "Respan",
    "type": "openai-compatible",
    "defaultUrl": "https://gateway.respan.ai/v1",
    "keyEnvKeys": [
      "RESPAN_API_KEY"
    ]
  },
  {
    "id": "routing-run",
    "name": "routing.run",
    "type": "openai-compatible",
    "defaultUrl": "https://api.routing.run/v1",
    "keyEnvKeys": [
      "ROUTING_RUN_API_KEY"
    ]
  },
  {
    "id": "ruapi",
    "name": "RuAPI",
    "type": "openai-compatible",
    "defaultUrl": "https://www.ruapi.ai/v1",
    "keyEnvKeys": [
      "RUAPI_API_KEY"
    ]
  },
  {
    "id": "runcrate",
    "name": "Runcrate",
    "type": "openai-compatible",
    "defaultUrl": "https://api.runcrate.ai/v1",
    "keyEnvKeys": [
      "RUNCRATE_API_KEY"
    ]
  },
  {
    "id": "runinfra",
    "name": "RunInfra",
    "type": "openai-compatible",
    "defaultUrl": "https://api.runinfra.ai/v1",
    "keyEnvKeys": [
      "RUNINFRA_GATEWAY_KEY"
    ]
  },
  {
    "id": "sagg",
    "name": "SAGG",
    "type": "openai-compatible",
    "defaultUrl": "https://api.privatedeskai.com/v1",
    "keyEnvKeys": [
      "SAGG_API_KEY"
    ]
  },
  {
    "id": "sakana",
    "name": "Sakana AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.sakana.ai/v1",
    "keyEnvKeys": [
      "SAKANA_API_KEY"
    ]
  },
  {
    "id": "sambanova",
    "name": "SambaNova",
    "type": "openai-compatible",
    "defaultUrl": "https://api.sambanova.ai/v1",
    "keyEnvKeys": [
      "SAMBANOVA_API_KEY"
    ]
  },
  {
    "id": "sandbase",
    "name": "SandBase",
    "type": "openai-compatible",
    "defaultUrl": "https://api.sandbase.ai/v1",
    "keyEnvKeys": [
      "SANDBASE_API_KEY"
    ]
  },
  {
    "id": "sarvam",
    "name": "Sarvam AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.sarvam.ai/v2",
    "keyEnvKeys": [
      "SARVAM_API_KEY"
    ]
  },
  {
    "id": "saygm",
    "name": "SayGM",
    "type": "openai-compatible",
    "defaultUrl": "https://api.saygm.com/v1",
    "keyEnvKeys": [
      "SAYGM_API_KEY"
    ]
  },
  {
    "id": "scaleway",
    "name": "Scaleway",
    "type": "openai-compatible",
    "defaultUrl": "https://api.scaleway.ai/v1",
    "keyEnvKeys": [
      "SCALEWAY_API_KEY"
    ]
  },
  {
    "id": "scnet-token-plan",
    "name": "SCNet Token Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://api.scnet.cn/api/llm/v1",
    "keyEnvKeys": [
      "SCNET_API_KEY"
    ]
  },
  {
    "id": "scx-ai",
    "name": "SCX.ai",
    "type": "openai-compatible",
    "defaultUrl": "https://api.scx.ai/v1",
    "keyEnvKeys": [
      "SCX_API_KEY"
    ]
  },
  {
    "id": "sensenova",
    "name": "SenseNova (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://token.sensenova.cn/v1",
    "keyEnvKeys": [
      "SENSENOVA_API_KEY"
    ]
  },
  {
    "id": "siliconflow",
    "name": "SiliconFlow",
    "type": "openai-compatible",
    "defaultUrl": "https://api.siliconflow.com/v1",
    "keyEnvKeys": [
      "SILICONFLOW_API_KEY"
    ]
  },
  {
    "id": "siliconflow-cn",
    "name": "SiliconFlow (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.siliconflow.cn/v1",
    "keyEnvKeys": [
      "SILICONFLOW_CN_API_KEY"
    ]
  },
  {
    "id": "sokkan",
    "name": "SOKKAN Router",
    "type": "openai-compatible",
    "defaultUrl": "https://router.sokkan.ch/v1",
    "keyEnvKeys": [
      "SOKKAN_API_KEY"
    ]
  },
  {
    "id": "sparrowcodes",
    "name": "SparrowCodes",
    "type": "openai-compatible",
    "defaultUrl": "https://api.sparrowcodes.com/v1",
    "keyEnvKeys": [
      "SPARROWCODES_API_KEY"
    ]
  },
  {
    "id": "stackit",
    "name": "STACKIT",
    "type": "openai-compatible",
    "defaultUrl": "https://api.openai-compat.model-serving.eu01.onstackit.cloud/v1",
    "keyEnvKeys": [
      "STACKIT_API_KEY"
    ]
  },
  {
    "id": "standardcompute",
    "name": "Standard Compute",
    "type": "openai-compatible",
    "defaultUrl": "https://api.stdcmpt.com/v1",
    "keyEnvKeys": [
      "STANDARDCOMPUTE_API_KEY"
    ]
  },
  {
    "id": "steadyrouter",
    "name": "SteadyRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.steadyrouter.com/v1",
    "keyEnvKeys": [
      "STEADYROUTER_API_KEY"
    ]
  },
  {
    "id": "stepfun",
    "name": "StepFun (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.stepfun.com/v1",
    "keyEnvKeys": [
      "STEPFUN_API_KEY"
    ]
  },
  {
    "id": "stepfun-ai",
    "name": "StepFun (Global)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.stepfun.ai/v1",
    "keyEnvKeys": [
      "STEPFUN_API_KEY"
    ]
  },
  {
    "id": "stepfun-ai-step-plan",
    "name": "StepFun Step Plan (Global)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.stepfun.ai/step_plan/v1",
    "keyEnvKeys": [
      "STEPFUN_API_KEY"
    ]
  },
  {
    "id": "stepfun-step-plan",
    "name": "StepFun Step Plan (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.stepfun.com/step_plan/v1",
    "keyEnvKeys": [
      "STEPFUN_API_KEY"
    ]
  },
  {
    "id": "stepping-stone",
    "name": "stepping stone AG",
    "type": "openai-compatible",
    "defaultUrl": "https://llm.stoney-cloud.com/v1",
    "keyEnvKeys": [
      "STONEY_API_KEY"
    ]
  },
  {
    "id": "subconscious",
    "name": "Subconscious",
    "type": "anthropic",
    "defaultUrl": "https://api.subconscious.dev",
    "keyEnvKeys": [
      "SUBCONSCIOUS_API_KEY"
    ]
  },
  {
    "id": "submodel",
    "name": "submodel",
    "type": "openai-compatible",
    "defaultUrl": "https://llm.submodel.ai/v1",
    "keyEnvKeys": [
      "SUBMODEL_INSTAGEN_ACCESS_KEY"
    ]
  },
  {
    "id": "subq",
    "name": "SubQ",
    "type": "openai-compatible",
    "defaultUrl": "https://api.subq.ai/v1",
    "keyEnvKeys": [
      "SUBQ_API_KEY"
    ]
  },
  {
    "id": "superbot-gg",
    "name": "superbot",
    "type": "openai-compatible",
    "defaultUrl": "https://api.superbot.gg/v1",
    "keyEnvKeys": [
      "SUPERBOT_API_KEY"
    ]
  },
  {
    "id": "synthetic",
    "name": "Synthetic",
    "type": "openai-compatible",
    "defaultUrl": "https://api.synthetic.new/openai/v1",
    "keyEnvKeys": [
      "SYNTHETIC_API_KEY"
    ]
  },
  {
    "id": "synthorai",
    "name": "Synthorai",
    "type": "openai-compatible",
    "defaultUrl": "https://synthorai.io/v1",
    "keyEnvKeys": [
      "SYNTHORAI_API_KEY"
    ]
  },
  {
    "id": "teamorouter",
    "name": "TeamoRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.teamorouter.com/v1",
    "keyEnvKeys": [
      "TEAMOROUTER_API_KEY"
    ]
  },
  {
    "id": "teapot-router",
    "name": "Teapot Router",
    "type": "openai-compatible",
    "defaultUrl": "https://api.teapotrouter.com/v1",
    "keyEnvKeys": [
      "TEAPOT_ROUTER_API_KEY"
    ]
  },
  {
    "id": "tencent-coding-plan",
    "name": "Tencent Coding Plan (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://api.lkeap.cloud.tencent.com/coding/v3",
    "keyEnvKeys": [
      "TENCENT_CODING_PLAN_API_KEY"
    ]
  },
  {
    "id": "tencent-token-plan",
    "name": "Tencent Token Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://tokenhub.tencentmaas.com/plan/v3",
    "keyEnvKeys": [
      "TENCENT_TOKEN_PLAN_API_KEY"
    ]
  },
  {
    "id": "tencent-token-plan-intl",
    "name": "Tencent Token Plan (International)",
    "type": "openai-compatible",
    "defaultUrl": "https://tokenhub-intl.tencentcloudmaas.com/plan/v3",
    "keyEnvKeys": [
      "TENCENT_TOKEN_PLAN_API_KEY"
    ]
  },
  {
    "id": "tencent-tokenhub",
    "name": "Tencent TokenHub",
    "type": "openai-compatible",
    "defaultUrl": "https://tokenhub.tencentmaas.com/v1",
    "keyEnvKeys": [
      "TENCENT_TOKENHUB_API_KEY"
    ]
  },
  {
    "id": "tensorx",
    "name": "TensorX",
    "type": "openai-compatible",
    "defaultUrl": "https://api.tensorx.ai/v1",
    "keyEnvKeys": [
      "TENSORX_API_KEY"
    ]
  },
  {
    "id": "tenstorrent",
    "name": "Tenstorrent",
    "type": "openai-compatible",
    "defaultUrl": "https://console.tenstorrent.com/v1",
    "keyEnvKeys": [
      "TENSTORRENT_API_KEY"
    ]
  },
  {
    "id": "the-grid-ai",
    "name": "The Grid AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.thegrid.ai/v1",
    "keyEnvKeys": [
      "THEGRID_API_KEY"
    ]
  },
  {
    "id": "therouter",
    "name": "TheRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.therouter.ai/v1",
    "keyEnvKeys": [
      "THEROUTER_API_KEY"
    ]
  },
  {
    "id": "thinkingmachines",
    "name": "Thinking Machines",
    "type": "openai-compatible",
    "defaultUrl": "https://serving.thinkingmachines.dev/prod/oai/api/v1",
    "keyEnvKeys": [
      "TINKER_API_KEY"
    ]
  },
  {
    "id": "tinfoil",
    "name": "Tinfoil",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.tinfoil.sh/v1",
    "keyEnvKeys": [
      "TINFOIL_API_KEY"
    ]
  },
  {
    "id": "toapis",
    "name": "ToAPIs",
    "type": "openai-compatible",
    "defaultUrl": "https://toapis.com/v1",
    "keyEnvKeys": [
      "TOAPIS_API_KEY"
    ]
  },
  {
    "id": "togetherai",
    "name": "Together AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.together.xyz/v1",
    "keyEnvKeys": [
      "TOGETHER_API_KEY"
    ]
  },
  {
    "id": "tokengo",
    "name": "TokenGo",
    "type": "openai-compatible",
    "defaultUrl": "https://api.tokengo.com/v1",
    "keyEnvKeys": [
      "TOKENGO_API_KEY"
    ]
  },
  {
    "id": "tokenharbor",
    "name": "Token Harbor",
    "type": "openai-compatible",
    "defaultUrl": "https://tokenharbor.ai/v1",
    "keyEnvKeys": [
      "TOKENHARBOR_API_KEY"
    ]
  },
  {
    "id": "tokenify",
    "name": "Tokenify",
    "type": "openai-compatible",
    "defaultUrl": "https://api.tokenify.dev/v1",
    "keyEnvKeys": [
      "TOKENIFY_API_KEY"
    ]
  },
  {
    "id": "tokenlab",
    "name": "TokenLab",
    "type": "openai-compatible",
    "defaultUrl": "https://api.tokenlab.sh/v1",
    "keyEnvKeys": [
      "TOKENLAB_API_KEY"
    ]
  },
  {
    "id": "tokenrouter",
    "name": "TokenRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.tokenrouter.com/v1",
    "keyEnvKeys": [
      "TOKENROUTER_API_KEY"
    ]
  },
  {
    "id": "tokenwatt",
    "name": "TokenWatt",
    "type": "openai-compatible",
    "defaultUrl": "https://api.tokenwatt.io/v1",
    "keyEnvKeys": [
      "TOKENWATT_API_KEY"
    ]
  },
  {
    "id": "trustedrouter",
    "name": "TrustedRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.trustedrouter.com/v1",
    "keyEnvKeys": [
      "TRUSTEDROUTER_API_KEY"
    ]
  },
  {
    "id": "trustedtokens",
    "name": "TrustedTokens",
    "type": "openai-compatible",
    "defaultUrl": "https://api.trustedtokens.eu/v1",
    "keyEnvKeys": [
      "TRUSTEDTOKENS_API_KEY"
    ]
  },
  {
    "id": "umans-ai",
    "name": "Umans AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.code.umans.ai/v1",
    "keyEnvKeys": [
      "UMANS_AI_API_KEY"
    ]
  },
  {
    "id": "umans-ai-coding-plan",
    "name": "Umans AI Coding Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://api.code.umans.ai/v1",
    "keyEnvKeys": [
      "UMANS_AI_CODING_PLAN_API_KEY"
    ]
  },
  {
    "id": "unbiased",
    "name": "Pareto by Unbiased",
    "type": "openai-compatible",
    "defaultUrl": "https://api.unbiased.ai/v1",
    "keyEnvKeys": [
      "UNBIASED_API_KEY"
    ]
  },
  {
    "id": "uncensuredai",
    "name": "UncensuredAI",
    "type": "openai-compatible",
    "defaultUrl": "https://uncensuredai.com/v1",
    "keyEnvKeys": [
      "UNCENSURED_API_KEY"
    ]
  },
  {
    "id": "unorouter",
    "name": "UnoRouter",
    "type": "openai-compatible",
    "defaultUrl": "https://api.unorouter.com/v1",
    "keyEnvKeys": [
      "UNOROUTER_API_KEY"
    ]
  },
  {
    "id": "unrestricted",
    "name": "Unrestricted",
    "type": "openai-compatible",
    "defaultUrl": "https://api.unrestricted.sh/v1",
    "keyEnvKeys": [
      "UNRESTRICTED_API_KEY"
    ]
  },
  {
    "id": "uplinkswitch",
    "name": "UplinkSwitch",
    "type": "openai-compatible",
    "defaultUrl": "https://api.uplinkswitch.com/v1",
    "keyEnvKeys": [
      "UPLINKSWITCH_API_KEY"
    ]
  },
  {
    "id": "upstage",
    "name": "Upstage",
    "type": "openai-compatible",
    "defaultUrl": "https://api.upstage.ai/v1/solar",
    "keyEnvKeys": [
      "UPSTAGE_API_KEY"
    ]
  },
  {
    "id": "vancine",
    "name": "Vancine",
    "type": "openai-compatible",
    "defaultUrl": "https://vancine.com/v1",
    "keyEnvKeys": [
      "VANCINE_API_KEY"
    ]
  },
  {
    "id": "venice",
    "name": "Venice AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.venice.ai/api/v1",
    "keyEnvKeys": [
      "VENICE_API_KEY"
    ]
  },
  {
    "id": "vercel",
    "name": "Vercel AI Gateway",
    "type": "openai-compatible",
    "defaultUrl": "https://ai-gateway.vercel.sh/v1",
    "keyEnvKeys": [
      "AI_GATEWAY_API_KEY"
    ]
  },
  {
    "id": "verda",
    "name": "Verda",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.verda.com/v1",
    "keyEnvKeys": [
      "VERDA_INFERENCE_API_KEY"
    ]
  },
  {
    "id": "vispark",
    "name": "Vispark",
    "type": "openai-compatible",
    "defaultUrl": "https://api.lab.vispark.in/v1",
    "keyEnvKeys": [
      "VISPARK_LAB_API_KEY"
    ]
  },
  {
    "id": "vivgrid",
    "name": "Vivgrid",
    "type": "openai-compatible",
    "defaultUrl": "https://api.vivgrid.com/v1",
    "keyEnvKeys": [
      "VIVGRID_API_KEY"
    ]
  },
  {
    "id": "volcengine",
    "name": "Volcengine Ark",
    "type": "openai-compatible",
    "defaultUrl": "https://ark.cn-beijing.volces.com/api/v3",
    "keyEnvKeys": [
      "ARK_API_KEY"
    ]
  },
  {
    "id": "volcengine-coding-plan",
    "name": "Volcengine Ark Coding Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://ark.cn-beijing.volces.com/api/coding/v3",
    "keyEnvKeys": [
      "ARK_CODING_PLAN_API_KEY"
    ]
  },
  {
    "id": "vultr",
    "name": "Vultr",
    "type": "openai-compatible",
    "defaultUrl": "https://api.vultrinference.com/v1",
    "keyEnvKeys": [
      "VULTR_API_KEY"
    ]
  },
  {
    "id": "wafer.ai",
    "name": "Wafer",
    "type": "openai-compatible",
    "defaultUrl": "https://pass.wafer.ai/v1",
    "keyEnvKeys": [
      "WAFER_API_KEY"
    ]
  },
  {
    "id": "wallaby",
    "name": "Wallaby",
    "type": "openai-compatible",
    "defaultUrl": "https://api.wallabytoken.com/v1",
    "keyEnvKeys": [
      "WALLABY_API_KEY"
    ]
  },
  {
    "id": "wally",
    "name": "Wally",
    "type": "openai-compatible",
    "defaultUrl": "https://inference.runanywhere.ai/v1",
    "keyEnvKeys": [
      "WALLY_API_KEY"
    ]
  },
  {
    "id": "wandb",
    "name": "CoreWeave",
    "type": "openai-compatible",
    "defaultUrl": "https://api.inference.wandb.ai/v1",
    "keyEnvKeys": [
      "WANDB_API_KEY"
    ]
  },
  {
    "id": "watt",
    "name": "Watt Cloud",
    "type": "openai-compatible",
    "defaultUrl": "https://api.watt-cloud.com/v1",
    "keyEnvKeys": [
      "WATT_API_KEY"
    ]
  },
  {
    "id": "xai",
    "name": "SpaceXSI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.x.ai/v1",
    "keyEnvKeys": [
      "XAI_API_KEY"
    ]
  },
  {
    "id": "xiaomi",
    "name": "Xiaomi",
    "type": "openai-compatible",
    "defaultUrl": "https://api.xiaomimimo.com/v1",
    "keyEnvKeys": [
      "XIAOMI_API_KEY"
    ]
  },
  {
    "id": "xiaomi-token-plan-ams",
    "name": "Xiaomi Token Plan (Europe)",
    "type": "openai-compatible",
    "defaultUrl": "https://token-plan-ams.xiaomimimo.com/v1",
    "keyEnvKeys": [
      "XIAOMI_API_KEY"
    ]
  },
  {
    "id": "xiaomi-token-plan-cn",
    "name": "Xiaomi Token Plan (China)",
    "type": "openai-compatible",
    "defaultUrl": "https://token-plan-cn.xiaomimimo.com/v1",
    "keyEnvKeys": [
      "XIAOMI_API_KEY"
    ]
  },
  {
    "id": "xiaomi-token-plan-sgp",
    "name": "Xiaomi Token Plan (Singapore)",
    "type": "openai-compatible",
    "defaultUrl": "https://token-plan-sgp.xiaomimimo.com/v1",
    "keyEnvKeys": [
      "XIAOMI_API_KEY"
    ]
  },
  {
    "id": "xpersona",
    "name": "Xpersona",
    "type": "openai-compatible",
    "defaultUrl": "https://www.xpersona.co/v1",
    "keyEnvKeys": [
      "XPERSONA_API_KEY"
    ]
  },
  {
    "id": "xxapi",
    "name": "xxapi",
    "type": "anthropic",
    "defaultUrl": "https://xxapi.ai",
    "keyEnvKeys": [
      "XXAPI_API_KEY"
    ]
  },
  {
    "id": "zai",
    "name": "Z.AI",
    "type": "openai-compatible",
    "defaultUrl": "https://api.z.ai/api/paas/v4",
    "keyEnvKeys": [
      "ZHIPU_API_KEY"
    ]
  },
  {
    "id": "zai-coding-plan",
    "name": "Z.AI Coding Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://api.z.ai/api/coding/paas/v4",
    "keyEnvKeys": [
      "ZHIPU_API_KEY"
    ]
  },
  {
    "id": "zeldoc",
    "name": "Zeldoc",
    "type": "openai-compatible",
    "defaultUrl": "https://api.zeldoc.ai/v1",
    "keyEnvKeys": [
      "ZELDOC_API_KEY"
    ]
  },
  {
    "id": "zenifra",
    "name": "Zenifra",
    "type": "openai-compatible",
    "defaultUrl": "https://ai.zenifra.com/v1",
    "keyEnvKeys": [
      "ZENIFRA_AI_API_KEY",
      "ZENIFRA_AI_KEY"
    ]
  },
  {
    "id": "zenmux",
    "name": "ZenMux",
    "type": "openai-compatible",
    "defaultUrl": "https://zenmux.ai/api/v1",
    "keyEnvKeys": [
      "ZENMUX_API_KEY"
    ]
  },
  {
    "id": "zerogpu",
    "name": "ZeroGPU",
    "type": "openai-compatible",
    "defaultUrl": "https://api.zerogpu.ai/v1",
    "keyEnvKeys": [
      "ZEROGPU_API_KEY"
    ]
  },
  {
    "id": "zhipuai",
    "name": "Zhipu AI",
    "type": "openai-compatible",
    "defaultUrl": "https://open.bigmodel.cn/api/paas/v4",
    "keyEnvKeys": [
      "ZHIPU_API_KEY"
    ]
  },
  {
    "id": "zhipuai-coding-plan",
    "name": "Zhipu AI Coding Plan",
    "type": "openai-compatible",
    "defaultUrl": "https://open.bigmodel.cn/api/coding/paas/v4",
    "keyEnvKeys": [
      "ZHIPU_API_KEY"
    ]
  },
  {
    "id": "zro",
    "name": "Zro",
    "type": "openai-compatible",
    "defaultUrl": "https://zro.moonmath.ai/v1",
    "keyEnvKeys": [
      "ZRO_API_KEY"
    ]
  }
];

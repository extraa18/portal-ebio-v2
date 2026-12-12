import { DESAIN_FORM_CONFIG } from "./configs/desain";
import { KONSUL_FORM_CONFIG } from "./configs/konsul";
import { SURAT_FORM_CONFIG } from "./configs/surat";
import type { ServiceFormConfig } from "./types";

const FORM_REGISTRY: Record<ServiceFormConfig["service"], ServiceFormConfig> = {
  surat: SURAT_FORM_CONFIG,
  desain: DESAIN_FORM_CONFIG,
  konsul: KONSUL_FORM_CONFIG,
};

export function getServiceFormConfig(
  service: ServiceFormConfig["service"],
): ServiceFormConfig | null {
  return FORM_REGISTRY[service] ?? null;
}

export { DESAIN_FORM_CONFIG, KONSUL_FORM_CONFIG, SURAT_FORM_CONFIG };

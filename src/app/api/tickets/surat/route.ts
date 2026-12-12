import type { NextRequest } from "next/server";
import { SURAT_FORM_CONFIG } from "@/modules/forms/configs/surat";
import { handleServiceTicketPost } from "@/modules/tickets/submit-handler";

export async function POST(request: NextRequest) {
  return handleServiceTicketPost(request, SURAT_FORM_CONFIG);
}

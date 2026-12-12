import type { NextRequest } from "next/server";
import { KONSUL_FORM_CONFIG } from "@/modules/forms/configs/konsul";
import { handleServiceTicketPost } from "@/modules/tickets/submit-handler";

export async function POST(request: NextRequest) {
  return handleServiceTicketPost(request, KONSUL_FORM_CONFIG);
}

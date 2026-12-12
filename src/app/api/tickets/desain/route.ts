import type { NextRequest } from "next/server";
import { DESAIN_FORM_CONFIG } from "@/modules/forms/configs/desain";
import { handleServiceTicketPost } from "@/modules/tickets/submit-handler";

export async function POST(request: NextRequest) {
  return handleServiceTicketPost(request, DESAIN_FORM_CONFIG);
}

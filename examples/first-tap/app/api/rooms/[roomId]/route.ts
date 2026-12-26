import { handleFirstTapHeadless } from "../../../headless-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (request: Request): Promise<Response> => handleFirstTapHeadless(request);

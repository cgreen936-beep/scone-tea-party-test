import { connection } from "next/server";
import { pullWixReadonly } from "@/lib/wix-readonly-pull";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  const result = await pullWixReadonly();
  return Response.json(result, { headers });
}

export async function POST() {
  await connection();
  const result = await pullWixReadonly();
  return Response.json(result, { headers });
}

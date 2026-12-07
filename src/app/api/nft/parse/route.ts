import { NextResponse } from "next/server";
import { z } from "zod";
import { parseNftUrl } from "@/lib/parser";

const bodySchema = z.object({
  url: z.string().min(3, "Please paste a valid link"),
});

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid URL" },
        { status: 400 }
      );
    }

    const meta = await parseNftUrl(parsed.data.url);
    return NextResponse.json(meta);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not parse URL. Check the format and try again.",
      },
      { status: 400 }
    );
  }
}

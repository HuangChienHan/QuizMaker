export function GET() {
  return Response.json(
    { error: "此舊版 API 已停用，請使用 /api/workspace" },
    { status: 410 },
  );
}
export const POST = GET;
export const DELETE = GET;

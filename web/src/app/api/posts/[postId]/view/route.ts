import {
  createValidatedUpstreamResponse,
  fetchPublic,
  proxyFailureError,
} from "@/core/api/server";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ postId: string }> }
) {
  const { postId } = await params;
  if (!/^[1-9]\d*$/.test(postId) || !Number.isSafeInteger(Number(postId))) {
    return Response.json(
      { isSuccess: false, code: "INVALID_REQUEST", message: "잘못된 게시글 ID입니다." },
      { status: 400 }
    );
  }
  try {
    const upstream = await fetchPublic(`${process.env.BASE_URL}/api/posts/${postId}/view`, {
      method: "POST",
      cache: "no-store",
    });
    const response = await createValidatedUpstreamResponse(upstream);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return proxyFailureError(error);
  }
}

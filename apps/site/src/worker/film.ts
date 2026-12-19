// The static asset binding can return a whole MP4 even for a byte-range request.
// Native players need single ranges to scrub, and some probe bytes 0-1 on open.
export async function filmResponse(request: Request, asset: Response): Promise<Response> {
  if (asset.status !== 200) return asset;
  if (request.method === "HEAD") {
    const headers = new Headers(asset.headers);
    headers.set("Accept-Ranges", "bytes");
    return new Response(null, { status: 200, headers });
  }
  if (!asset.body || request.method !== "GET") return asset;
  const headers = new Headers(asset.headers);
  headers.set("Accept-Ranges", "bytes");
  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get("Range") ?? "");
  const ifRange = request.headers.get("If-Range");
  if (!range || (!range[1] && !range[2]) || (ifRange && ifRange !== headers.get("ETag"))) {
    return new Response(asset.body, { headers });
  }

  // Stream the usual initial request directly. Only slice the small web cuts
  // when the browser asks for a bounded portion or the size is unknown.
  const length = Number(headers.get("Content-Length"));
  if (range[1] === "0" && !range[2] && length > 0) {
    headers.set("Content-Range", `bytes 0-${length - 1}/${length}`);
    return new Response(asset.body, { status: 206, headers });
  }

  const data = await asset.arrayBuffer();
  const size = data.byteLength;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
  headers.delete("Content-Length");
  if (start > end) {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  return new Response(new Uint8Array(data, start, end - start + 1), { status: 206, headers });
}

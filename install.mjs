// ملف التثبيت المباشر (manifest) لكل تطبيق
const APPS = {
  esign:   ["ESign.ipa",   "p3.xyz.yyyue.esign",          "2.0",   "ESign"],
  gbox:    ["GBox.ipa",    "com.ncs.gbox",                "5.7.6", "GBox"],
  esignxo: ["ESignXO.ipa", "p3.xyz.yyyue.esign.lucfer.xo","5.0.1", "ESign XO"],
  feather: ["Feather.ipa", "kh.crysalis.feather",         "1.0.2", "Feather"],
};

export function GET(request) {
  const url = new URL(request.url);
  const app = APPS[url.searchParams.get("app")];
  if (!app) return new Response("Not found", { status: 404 });
  const [file, id, version, title] = app;
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>items</key><array><dict>
<key>assets</key><array><dict>
<key>kind</key><string>software-package</string>
<key>url</key><string>${url.origin}/signed/${file}</string>
</dict></array>
<key>metadata</key><dict>
<key>bundle-identifier</key><string>${id}</string>
<key>bundle-version</key><string>${version}</string>
<key>kind</key><string>software</string>
<key>title</key><string>${title}</string>
</dict></dict></array></dict></plist>`;
  return new Response(plist, { headers: { "Content-Type": "text/xml; charset=utf-8", "Cache-Control": "no-store" } });
}

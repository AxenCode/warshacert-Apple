// خدمة استخراج UDID (Cloudflare Worker). لا تحفظ أي بيانات.
// ملف التثبيت المباشر (manifest) لكل تطبيق
const APPS = {
  esign:   ["ESign.ipa",   "p3.xyz.yyyue.esign",          "2.0",   "ESign"],
  gbox:    ["GBox.ipa",    "com.ncs.gbox",                "5.7.6", "GBox"],
  esignxo: ["ESignXO.ipa", "p3.xyz.yyyue.esign.lucfer.xo","5.0.1", "ESign XO"],
  feather: ["Feather.ipa", "kh.crysalis.feather",         "1.0.2", "Feather"],
};

function install(request) {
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const isApi = url.pathname === "/api/udid";

    if (url.pathname === "/udid.mobileconfig" || (isApi && request.method === "GET")) {
      const profile = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadContent</key><dict>
<key>URL</key><string>${url.origin}/receive</string>
<key>DeviceAttributes</key><array><string>UDID</string><string>PRODUCT</string></array>
</dict>
<key>PayloadOrganization</key><string>WarshaCert</string>
<key>PayloadDisplayName</key><string>WarshaCert - UDID</string>
<key>PayloadDescription</key><string>يرسل رقم UDID ونوع جهازك إلى WarshaCert لإتمام طلب الشهادة.</string>
<key>PayloadIdentifier</key><string>ly.warshacert.udid</string>
<key>PayloadUUID</key><string>${crypto.randomUUID()}</string>
<key>PayloadType</key><string>Profile Service</string>
<key>PayloadVersion</key><integer>1</integer>
</dict></plist>`;
      return new Response(profile, {
        headers: { "Content-Type": "application/x-apple-aspen-config; charset=utf-8" },
      });
    }

    if ((url.pathname === "/receive" || isApi) && request.method === "POST") {
      if (Number(request.headers.get("content-length") || 0) > 65536) return new Response("Too large", { status: 413 });
      const body = await request.text();
      if (body.length > 65536) return new Response("Too large", { status: 413 });
      const udid = body.match(/<key>UDID<\/key>\s*<string>([A-Fa-f0-9-]{25,40})<\/string>/);
      if (!udid) return new Response("UDID not found", { status: 400 });
      const product = body.match(/<key>PRODUCT<\/key>\s*<string>(iP[A-Za-z]+[0-9]+,[0-9]+)<\/string>/);
      const device = product ? "&d=" + product[1] : "";
      // iOS يتطلب تحويل 301 ليفتح الموقع في Safari
      return Response.redirect(url.origin + "/#udid=" + udid[1] + device, 301);
    }

    if (url.pathname === "/api/install" && request.method === "GET") return install(request);

    return env.ASSETS.fetch(request);
  },
};

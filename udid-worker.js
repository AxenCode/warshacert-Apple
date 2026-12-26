// خدمة استخراج UDID (Cloudflare Worker). لا تحفظ أي بيانات.
const SITE = "https://ضع-رابط-موقعك-هنا/";

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/udid.mobileconfig") {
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

    if (url.pathname === "/receive" && request.method === "POST") {
      const body = await request.text();
      const udid = body.match(/<key>UDID<\/key>\s*<string>([A-Fa-f0-9-]{25,40})<\/string>/);
      if (!udid) return new Response("UDID not found", { status: 400 });
      // iOS يتطلب تحويل 301 ليفتح الموقع في Safari
      return Response.redirect(new URL("#udid=" + udid[1], SITE).href, 301);
    }

    return new Response("Not found", { status: 404 });
  },
};

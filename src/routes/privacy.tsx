import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
  head: () => ({
    meta: [
      { title: "Privacy — 3DPrintTune" },
      {
        name: "description",
        content:
          "How 3DPrintTune stores browser settings, account data, chat photos, usage activity, and AI chat content.",
      },
      { property: "og:title", content: "Privacy — 3DPrintTune" },
      {
        property: "og:description",
        content:
          "Plain-language details about 3DPrintTune data storage, AI chats, analytics, and retention.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const headingClass = "mb-2 mt-6 text-lg font-semibold text-foreground first:mt-0";
const listClass = "list-disc space-y-2 pl-5";

function PrivacyPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Privacy</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This page explains what 3DPrintTune keeps on your device, stores in your account, and sends
          to services that help run the app.
        </p>

        <Card className="mt-6">
          <CardContent className="pt-6 text-sm leading-6 text-muted-foreground">
            <h2 className={headingClass}>Stored only in your browser</h2>
            <ul className={listClass}>
              <li>Setup checklist progress.</li>
              <li>Your selected printer and filament.</li>
              <li>Your current chat session, which clears when you close the tab.</li>
            </ul>
            <p className="mt-3">
              These browser settings remain on this device until you clear the site's browser data.
              They are not synced to your account. Filament settings are also kept locally for
              guests and for signed-in users between account updates.
            </p>

            <h2 className={headingClass}>Stored in your account</h2>
            <p>If you sign in, 3DPrintTune stores these items in your account:</p>
            <ul className={listClass}>
              <li>Custom printers and edits to printer profiles.</li>
              <li>Filament settings, custom filaments, manufacturers, and notes.</li>
              <li>Your troubleshooting history.</li>
              <li>Photos saved with troubleshooting history entries.</li>
            </ul>
            <p className="mt-3">
              Guests' photos are never uploaded or stored. If you sign in with Google, Google
              receives the information needed to authenticate you. Lovable Cloud stores your
              sign-in account and keeps session details in your browser so you stay signed in.
            </p>

            <h2 className={headingClass}>AI chat</h2>
            <p>
              Your chat messages and any attached photo are sent to a third-party AI provider to
              generate answers. Avoid including passwords, private documents, or other sensitive
              information in chats or photos.
            </p>

            <h2 className={headingClass}>3DPrintTune usage activity</h2>
            <ul className={listClass}>
              <li>
                3DPrintTune records page views and feature use, including which printer and filament
                type is selected and which buttons are used.
              </li>
              <li>
                Chat message text is never recorded in usage activity. Only a general topic
                category is recorded. Custom filament names are never recorded.
              </li>
              <li>
                For guests, a hashed form of the IP address—not the raw address—is used only to
                limit abuse of the AI chat. It is not shown to anyone.
              </li>
              <li>
                The site owner can see activity records, including the account name or email of
                signed-in users.
              </li>
            </ul>

            <h2 className={headingClass}>Lovable visitor analytics</h2>
            <p>
              Lovable's analytics uses no cookies, stores nothing on your device, doesn't keep IP
              addresses, and doesn't identify you. Lovable collects this data for us.{" "}
              <a
                href="https://lovable.dev/privacy"
                target="_blank"
                rel="noreferrer"
                className="text-primary underline underline-offset-4"
              >
                Lovable's privacy policy
              </a>{" "}
              explains how it handles it.
            </p>
            <p className="mt-3">
              It records pages visited, where visitors came from, their country, browser, operating
              system and device type, how long they stay, how fast pages load, errors, and clicks.
              We record clicks and other actions for every visitor, unless your browser sends a
              Global Privacy Control signal.
            </p>
            <p className="mt-3">
              We count basic visit statistics for every visitor: pages visited, time on page, page
              speed and errors. This uses no cookies and doesn't identify you.
            </p>

            <h2 className={headingClass}>Data retention</h2>
            <ul className={listClass}>
              <li>3DPrintTune usage activity records are deleted after 365 days.</li>
              <li>Hashed guest IP addresses are cleared from activity records after 30 days.</li>
              <li>
                Lovable keeps detailed visitor analytics for 90 days and daily summaries for one
                year.
              </li>
              <li>Your current chat session clears when you close the tab.</li>
            </ul>

            <h2 className={headingClass}>Hosting cookie</h2>
            <p>
              Our hosting provider sets one strictly necessary cookie. It makes sure every page you
              load comes from the same version of the site. It holds no information about you and
              expires within 7 days.
            </p>

            <h2 className={headingClass}>Questions or data deletion</h2>
            <p className="mb-3">
              To permanently delete your account and its stored data, sign in, open the Account
              menu, choose My Account, then select Delete My Account. This also clears settings, history, and the
              current chat from this browser where possible. Copies on other devices and content
              already sent to the AI provider cannot be erased here.
            </p>
            <p>
              For privacy questions or to ask for your account data to be deleted, contact:{" "}
              <span className="font-medium text-foreground">[YOUR CONTACT EMAIL]</span>
            </p>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

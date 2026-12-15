import { useEffect, useRef, type CSSProperties } from "react";
import "./IntegrationsMarquee.css";

type Tool = { name: string; logo: string };

// مسیر logo را با همان فایل‌های قدیمی‌ات عوض کن
const ROW_ONE: Tool[] = [
  { name: "HubSpot", logo: "/logos/hubspot.svg" },
  { name: "Salesforce", logo: "/logos/salesforce.svg" },
  { name: "QuickBooks", logo: "/logos/quickbooks.svg" },
  { name: "ServiceTitan", logo: "/logos/servicetitan.svg" },
  { name: "Jobber", logo: "/logos/jobber.svg" },
  { name: "Housecall Pro", logo: "/logos/housecallpro.svg" },
];

const ROW_TWO: Tool[] = [
  { name: "Stripe", logo: "/logos/stripe.svg" },
  { name: "Google Calendar", logo: "/logos/google-calendar.svg" },
  { name: "Microsoft 365", logo: "/logos/microsoft-365.svg" },
  { name: "Slack", logo: "/logos/slack.svg" },
  { name: "Microsoft Teams", logo: "/logos/microsoft-teams.svg" },
];

function Row({
  tools,
  reverse = false,
  secondsPerLogo = 5,
}: {
  tools: Tool[];
  reverse?: boolean;
  secondsPerLogo?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // تکرار تا گروه از عرض صفحه پهن‌تر شود و لوپ دیده نشود
  const copies = Math.max(2, Math.ceil(12 / tools.length));
  const list = Array.from({ length: copies }, () => tools).flat();

  // وقتی بیرون از دید است انیمیشن متوقف می‌شود
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      el.dataset.offscreen = entry.isIntersecting ? "false" : "true";
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const style = {
    "--im-duration": `${list.length * secondsPerLogo}s`,
  } as CSSProperties;

  const renderGroup = (hideAll: boolean) => (
    <ul className="im-group" aria-hidden={hideAll || undefined}>
      {list.map((tool, i) => (
        <li
          className="im-item"
          key={`${tool.name}-${i}`}
          aria-hidden={i >= tools.length || undefined}
        >
          <img
            src={tool.logo}
            alt=""
            width={28}
            height={28}
            loading="lazy"
            decoding="async"
            draggable={false}
          />
          <span>{tool.name}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <div
      ref={ref}
      className={`im-row${reverse ? " im-row--reverse" : ""}`}
      style={style}
    >
      <div className="im-track">
        {renderGroup(false)}
        {renderGroup(true)}
      </div>
    </div>
  );
}

export default function IntegrationsMarquee() {
  return (
    <section className="im" aria-labelledby="im-title">
      <h2 id="im-title" className="im-title">
        Works with the tools you already use
      </h2>
      <div className="im-rows">
        <Row tools={ROW_ONE} />
        <Row tools={ROW_TWO} reverse secondsPerLogo={6} />
      </div>
    </section>
  );
}

import type { PageSection, SectionType, SectionProps } from "@/types/control/pages";

export type PageTemplate = {
  id: string;
  name: string;
  description: string;
  build: () => PageSection[];
};

let counter = 0;

function section(type: SectionType, props: SectionProps): PageSection {
  counter += 1;
  return { id: `tpl-${type}-${counter}`, type, props };
}

function leadCapture(): PageSection[] {
  counter = 0;
  return [
    section("hero", {
      headline: "Get more customers, without the busywork",
      subheadline:
        "Tell us what you need and we will come back with a clear plan and a fixed quote — no obligation.",
      cta_text: "Get my free quote",
      cta_url: "#form",
    }),
    section("form", {
      heading: "Request your free quote",
      form_id: "",
    }),
    section("features", {
      heading: "Why businesses choose us",
      items: [
        {
          title: "Fast turnaround",
          text: "Most projects kick off within a few business days of your enquiry.",
        },
        {
          title: "Fixed pricing",
          text: "You approve the quote before we start. No surprise invoices later.",
        },
        {
          title: "Real humans",
          text: "You talk to the people doing the work, not a ticket queue.",
        },
      ],
    }),
    section("faq", {
      heading: "Frequently asked questions",
      items: [
        {
          q: "How much does it cost?",
          a: "Every project is quoted individually after a short discovery call. The quote is fixed before any work starts.",
        },
        {
          q: "How quickly will I hear back?",
          a: "We reply to every enquiry within one business day.",
        },
      ],
    }),
  ];
}

function salesPage(): PageSection[] {
  counter = 0;
  return [
    section("hero", {
      headline: "The system that runs your growth for you",
      subheadline:
        "One platform for your leads, projects, invoices and follow-up — built for small teams that punch above their weight.",
      cta_text: "See plans and pricing",
      cta_url: "#pricing",
    }),
    section("features", {
      heading: "Everything in one place",
      items: [
        {
          title: "CRM & pipeline",
          text: "Every lead, deal and conversation tracked from first click to closed won.",
        },
        {
          title: "Projects & tasks",
          text: "Deliver client work with boards, deadlines and time tracking built in.",
        },
        {
          title: "Invoices & payments",
          text: "Send professional invoices and get paid faster with automatic reminders.",
        },
      ],
    }),
    section("testimonials", {
      heading: "What our clients say",
      items: [
        {
          quote:
            "We replaced four tools with this one system and finally know where every lead stands.",
          name: "Sarah Mitchell",
          role: "Owner, Mitchell Consulting",
        },
        {
          quote:
            "Invoices go out on time, follow-ups happen automatically, and I got my evenings back.",
          name: "James Davidson",
          role: "Director, Davidson Builders",
        },
      ],
    }),
    section("pricing", {
      heading: "Simple, honest pricing",
      items: [
        {
          name: "Starter",
          price: "$49/mo",
          features: "Up to 500 contacts\n1 pipeline\nForms & landing pages\nEmail support",
        },
        {
          name: "Growth",
          price: "$119/mo",
          features:
            "Up to 5,000 contacts\nUnlimited pipelines\nFunnels & automation\nPriority support",
        },
        {
          name: "Scale",
          price: "$249/mo",
          features:
            "Unlimited contacts\nMultiple workspaces\nCustom branding\nDedicated account manager",
        },
      ],
    }),
    section("faq", {
      heading: "Frequently asked questions",
      items: [
        {
          q: "Can I change plans later?",
          a: "Yes — upgrade or downgrade at any time and the change applies from your next billing cycle.",
        },
        {
          q: "Is there a contract?",
          a: "No lock-in. Plans are month to month and you can cancel whenever you like.",
        },
        {
          q: "Do you migrate my existing data?",
          a: "On Growth and Scale plans our team imports your contacts and deals for free.",
        },
      ],
    }),
    section("cta", {
      headline: "Ready to run your business in one system?",
      button_text: "Start today",
      button_url: "#pricing",
    }),
  ];
}

function comingSoon(): PageSection[] {
  counter = 0;
  return [
    section("hero", {
      headline: "Something new is coming",
      subheadline:
        "We are putting the finishing touches on something we think you will love. Join the waitlist to be first in line.",
      cta_text: "Join the waitlist",
      cta_url: "#form",
    }),
    section("richtext", {
      heading: "Why we are building this",
      body: "We kept hearing the same story: small teams drowning in disconnected tools, spreadsheets and missed follow-ups. So we built the system we always wished existed — and we are almost ready to share it with you.",
    }),
    section("form", {
      heading: "Join the waitlist",
      form_id: "",
    }),
  ];
}

export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    id: "lead-capture",
    name: "Lead capture",
    description: "Hero, quote form, benefits and FAQ — the classic lead page.",
    build: leadCapture,
  },
  {
    id: "sales-page",
    name: "Sales page",
    description: "Hero, features, testimonials, pricing, FAQ and a closing call to action.",
    build: salesPage,
  },
  {
    id: "coming-soon",
    name: "Coming soon",
    description: "Announcement hero, the story, and a waitlist form.",
    build: comingSoon,
  },
];

export function templateSections(templateId: string | null | undefined): PageSection[] {
  const template = PAGE_TEMPLATES.find((entry) => entry.id === templateId);
  return template ? template.build() : leadCapture();
}

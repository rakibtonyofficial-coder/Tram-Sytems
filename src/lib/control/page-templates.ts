import type { PageSection, SectionType, SectionProps } from "@/types/control/pages";

export type PageTemplate = {
  id: string;
  name: string;
  /** Who the template is for — shown on the gallery card. */
  audience: string;
  description: string;
  /** Gallery filter category (GHL-style picker chips). */
  category: TemplateCategory;
  build: () => PageSection[];
};

export type TemplateCategory =
  | "Agency"
  | "Coaching"
  | "Local Business"
  | "SaaS"
  | "Lead Generation"
  | "General";

/** Filter chips for the gallery, in display order. */
export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  "Agency",
  "Coaching",
  "Local Business",
  "SaaS",
  "Lead Generation",
  "General",
];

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
          price: "€49/mo",
          features: "Up to 500 contacts\n1 pipeline\nForms & landing pages\nEmail support",
        },
        {
          name: "Growth",
          price: "€119/mo",
          features:
            "Up to 5,000 contacts\nUnlimited pipelines\nFunnels & automation\nPriority support",
        },
        {
          name: "Scale",
          price: "€249/mo",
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

function agencyServices(): PageSection[] {
  counter = 0;
  return [
    section("hero", {
      headline: "Most businesses do not have a marketing problem. They have a systems problem.",
      subheadline:
        "We build the system behind your growth: the offer, the pipeline, the follow up and the software that ties it together, so leads stop slipping through the cracks.",
      cta_text: "Get my free systems audit",
      cta_url: "#form",
    }),
    section("features", {
      heading: "What we build for you",
      items: [
        {
          title: "Growth systems",
          text: "Organic content and lead capture that compound, planned as one system instead of random posts.",
        },
        {
          title: "Custom software",
          text: "Dashboards, portals and internal tools built around how your business actually runs.",
        },
        {
          title: "AI and automation",
          text: "Practical AI and automations that remove the busywork your team repeats every week.",
        },
      ],
    }),
    section("testimonials", {
      heading: "Results our clients talk about",
      items: [
        {
          quote:
            "Your customer's words will go here. Replace this with a real result as soon as you have one you can share.",
          name: "Your client",
          role: "Their business and city",
        },
      ],
    }),
    section("richtext", {
      heading: "How we work",
      body: "We start with a short audit of where leads and time are leaking in your business. Then we build the smallest system that fixes the biggest leak first, and grow it from there. You always know what is being built, what it costs and what it is for.",
    }),
    section("lead_form", {
      heading: "Request your free systems audit",
      button_label: "Request my audit",
      mode: "lead",
      collect_phone: true,
      collect_service: true,
      service_options:
        "Growth system\nCustom software\nAI and automation\nNot sure yet",
    }),
    section("cta", {
      headline: "Prefer to talk it through first? Send the form above and we will reply within one business day.",
      button_text: "Start with the form",
      button_url: "#form",
    }),
  ];
}

function coachConsultant(): PageSection[] {
  counter = 0;
  return [
    section("hero", {
      headline: "Book a call and leave with a clear plan",
      subheadline:
        "One focused conversation about where your business is leaking time and money, and the exact system that would fix it. No pressure and no obligation.",
      cta_text: "Book my call",
      cta_url: "#form",
    }),
    section("richtext", {
      heading: "Meet your consultant",
      body: "Write two or three honest sentences here about who you are, who you help and why you are the right person to help them. Keep it human. People book calls with people, not with logos.",
    }),
    section("features", {
      heading: "What you walk away with",
      items: [
        {
          title: "A clear diagnosis",
          text: "We pinpoint the one bottleneck that is costing you the most right now.",
        },
        {
          title: "A step by step plan",
          text: "You leave knowing exactly what to build or fix first, second and third.",
        },
        {
          title: "Honest next steps",
          text: "If we are the right fit, we will say so. If we are not, the plan is still yours to keep.",
        },
      ],
    }),
    section("lead_form", {
      heading: "Request your call",
      button_label: "Request my call",
      mode: "booking",
      collect_phone: true,
      collect_service: true,
      service_options: "Business coaching\nConsulting\nAdvisory session",
    }),
    section("faq", {
      heading: "Before you book",
      items: [
        {
          q: "How long is the call?",
          a: "Plan for 30 minutes. If we need longer, we will book a follow up on the call.",
        },
        {
          q: "Is the call really free?",
          a: "Yes. The first call is a working session, not a sales pitch. You leave with a plan either way.",
        },
        {
          q: "What happens after I request a time?",
          a: "We confirm your time personally by email or phone, usually within one business day.",
        },
      ],
    }),
    section("cta", {
      headline: "Your next client is closer than you think. It starts with one conversation.",
      button_text: "Book my call",
      button_url: "#form",
    }),
  ];
}

function localBusiness(): PageSection[] {
  counter = 0;
  return [
    section("hero", {
      headline: "The local team your neighbours already trust",
      subheadline:
        "Tell us what you need, get a clear price before we start, and deal with real people from start to finish.",
      cta_text: "Get my free quote",
      cta_url: "#form",
    }),
    section("features", {
      heading: "What we do",
      items: [
        {
          title: "Service one",
          text: "Describe your main service here in one or two plain sentences. Say who it is for and what result they get.",
        },
        {
          title: "Service two",
          text: "Describe your second service here. Keep the focus on the outcome your customer cares about.",
        },
        {
          title: "Service three",
          text: "Describe your third service here. If you have more, add another features section in the editor.",
        },
      ],
    }),
    section("testimonials", {
      heading: "What locals say about us",
      items: [
        {
          quote:
            "Your customer's words will go here. Replace this with a real review as soon as you have one you can share.",
          name: "Your customer",
          role: "Their neighbourhood",
        },
      ],
    }),
    section("lead_form", {
      heading: "Request your free quote",
      button_label: "Request my quote",
      mode: "lead",
      collect_phone: true,
      collect_service: true,
      service_options: "Service one\nService two\nService three\nSomething else",
    }),
    section("richtext", {
      heading: "Visit or call us",
      body: "Your address, opening hours and phone number go here. Replace this text in the editor so customers can find you in one glance.",
    }),
    section("cta", {
      headline: "Ready when you are. Send the form and we will take it from there.",
      button_text: "Get my free quote",
      button_url: "#form",
    }),
  ];
}

function saasProduct(): PageSection[] {
  counter = 0;
  return [
    section("hero", {
      headline: "The system that runs your business while you sleep",
      subheadline:
        "Describe your product in one sentence here: what it does, who it is for and the painful manual work it removes.",
      cta_text: "Join the early access list",
      cta_url: "#form",
    }),
    section("features", {
      heading: "Why teams switch to us",
      items: [
        {
          title: "Everything in one place",
          text: "Name the scattered tools or spreadsheets your product replaces, and what changes when they live in one system.",
        },
        {
          title: "Built to save hours",
          text: "Describe the automation or workflow that gives your users their time back every single week.",
        },
        {
          title: "Clear from day one",
          text: "Describe how a new user gets value fast, without training sessions or a manual.",
        },
      ],
    }),
    section("pricing", {
      heading: "Simple pricing, published when you are ready",
      items: [
        {
          name: "Starter",
          price: "Your price",
          features: "Core features\nFor small teams\nEmail support",
        },
        {
          name: "Growth",
          price: "Your price",
          features: "Everything in Starter\nAutomation included\nPriority support",
        },
        {
          name: "Scale",
          price: "Your price",
          features: "Everything in Growth\nUnlimited usage\nDedicated support",
        },
      ],
    }),
    section("lead_form", {
      heading: "Get early access",
      button_label: "Request early access",
      mode: "lead",
      collect_phone: false,
      collect_service: true,
      service_options: "Just me\nSmall team (2 to 10)\nGrowing business (11 plus)",
    }),
    section("faq", {
      heading: "Questions, answered",
      items: [
        {
          q: "When does it launch?",
          a: "Write your honest timeline here. Early access members are invited in order, before the public launch.",
        },
        {
          q: "What does early access cost?",
          a: "Explain your early access pricing here, or say plainly that it is free while in early access.",
        },
      ],
    }),
    section("cta", {
      headline: "Be first in line when doors open.",
      button_text: "Join the list",
      button_url: "#form",
    }),
  ];
}

export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    id: "agency-services",
    name: "Agency / Services",
    audience: "Agencies and service businesses that sell expertise",
    description:
      "Hero, services, proof, how we work, and a lead form that lands straight in your CRM.",
    category: "Agency",
    build: agencyServices,
  },
  {
    id: "coach-consultant",
    name: "Coach / Consultant — Book a Call",
    audience: "Coaches, consultants and advisors who sell calls",
    description:
      "Hero, about, outcomes, a booking form with preferred date and time, FAQ and a closing call to action.",
    category: "Coaching",
    build: coachConsultant,
  },
  {
    id: "local-business",
    name: "Local Business",
    audience: "Local businesses that win work from their area",
    description:
      "Hero, services, reviews, a quote request form, and your contact details where customers look for them.",
    category: "Local Business",
    build: localBusiness,
  },
  {
    id: "saas-product",
    name: "SaaS / Product",
    audience: "Software and product launches collecting early access signups",
    description:
      "Hero, features, pricing, an early access lead form and FAQ.",
    category: "SaaS",
    build: saasProduct,
  },
  {
    id: "lead-capture",
    name: "Lead capture",
    audience: "Any business that needs enquiries fast",
    description: "Hero, quote form, benefits and FAQ — the classic lead page.",
    category: "Lead Generation",
    build: leadCapture,
  },
  {
    id: "sales-page",
    name: "Sales page",
    audience: "Businesses selling one clear offer",
    description: "Hero, features, testimonials, pricing, FAQ and a closing call to action.",
    category: "General",
    build: salesPage,
  },
  {
    id: "coming-soon",
    name: "Coming soon",
    audience: "Launches building a waitlist before day one",
    description: "Announcement hero, the story, and a waitlist form.",
    category: "Lead Generation",
    build: comingSoon,
  },
];

export function templateSections(templateId: string | null | undefined): PageSection[] {
  const template = PAGE_TEMPLATES.find((entry) => entry.id === templateId);
  return template ? template.build() : leadCapture();
}

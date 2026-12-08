import {
  columnsLayoutRatios,
  dividerSpacingPx,
  imageWidthPercent,
  propAlign,
  propColumns,
  propDividerStyle,
  propGap,
  propItems,
  propSpacerHeight,
  propText,
  type FaqItem,
  type FeatureItem,
  type PageSection,
  type PricingItem,
  type TestimonialItem,
} from "@/types/control/pages";
import { safeHttpUrl } from "@/lib/control/safe-url";
import { parseVideoEmbed } from "@/lib/control/video-embed";
import { publicSubmitLabel, type PublicForm } from "@/types/control/forms";
import PublicFormFields from "./public-form";
import LeadFormFields from "./lead-form";
import styles from "./page.module.css";

/**
 * Static, non-interactive stand-in for the lead_form block, used by
 * in-app previews (template demo, builder live preview). It mirrors
 * the real form's fields from the section's own props, but nothing
 * here can be typed into or submitted — previews never create leads.
 */
function LeadFormPreview({ section }: { section: PageSection }) {
  const props = section.props;
  const mode = propText(props, "mode") === "booking" ? "booking" : "lead";
  const buttonLabel =
    propText(props, "button_label") ||
    (mode === "booking" ? "Request my call" : "Send request");
  const serviceOptions =
    props.collect_service === true
      ? propText(props, "service_options")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
      : [];

  return (
    <div className={styles.form} aria-hidden="true">
      <label className={styles.field}>
        <span>Your name *</span>
        <input type="text" className={styles.input} disabled placeholder="Jane Smith" />
      </label>
      <label className={styles.field}>
        <span>Email *</span>
        <input type="email" className={styles.input} disabled placeholder="jane@company.com" />
      </label>
      {props.collect_phone === true && (
        <label className={styles.field}>
          <span>Phone</span>
          <input type="tel" className={styles.input} disabled placeholder="0400 000 000" />
        </label>
      )}
      {serviceOptions.length > 0 && (
        <label className={styles.field}>
          <span>What are you interested in?</span>
          <select className={styles.input} disabled defaultValue="">
            <option value="" disabled>
              Choose…
            </option>
            {serviceOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      )}
      {mode === "booking" && (
        <>
          <label className={styles.field}>
            <span>Preferred date *</span>
            <input type="date" className={styles.input} disabled />
          </label>
          <label className={styles.field}>
            <span>Preferred time</span>
            <input type="time" className={styles.input} disabled />
          </label>
        </>
      )}
      <label className={styles.field}>
        <span>Anything we should know?</span>
        <textarea rows={4} className={styles.textarea} disabled />
      </label>
      <button type="button" className={styles.formButton} disabled>
        {buttonLabel}
      </button>
    </div>
  );
}

export default function SectionRenderer({
  sections,
  formsById,
  pageId,
  preview = false,
}: {
  sections: PageSection[];
  formsById: Record<string, PublicForm | null>;
  pageId?: string;
  /**
   * Preview mode (template demo + builder live preview): form blocks
   * render as static, disabled mock-ups and nothing can submit.
   * The public route never passes this, so live pages are unchanged.
   */
  preview?: boolean;
}) {
  function renderSection(section: PageSection, depth: number) {
    const props = section.props;

    switch (section.type) {
          case "hero": {
            const headline = propText(props, "headline");
            const subheadline = propText(props, "subheadline");
            const ctaText = propText(props, "cta_text");
            const ctaUrl = propText(props, "cta_url");
            return (
              <section key={section.id} className={`${styles.sectionInner} ${styles.hero}`}>
                {headline && <h1 className={styles.heroHeadline}>{headline}</h1>}
                {subheadline && <p className={styles.heroSub}>{subheadline}</p>}
                {ctaText && ctaUrl && (
                  <a className={styles.button} href={ctaUrl}>
                    {ctaText}
                  </a>
                )}
              </section>
            );
          }

          case "richtext": {
            const heading = propText(props, "heading");
            const body = propText(props, "body");
            return (
              <section key={section.id} className={styles.sectionInner}>
                {heading && <h2 className={styles.sectionHeading}>{heading}</h2>}
                {body && <p className={styles.richtextBody}>{body}</p>}
              </section>
            );
          }

          case "features": {
            const heading = propText(props, "heading");
            const items = propItems<FeatureItem>(props, "items");
            return (
              <section key={section.id} className={styles.sectionInner}>
                {heading && <h2 className={styles.sectionHeading}>{heading}</h2>}
                <div className={styles.grid}>
                  {items.map((item, index) => (
                    <div key={index} className={styles.card}>
                      {item.title && <h3 className={styles.cardTitle}>{item.title}</h3>}
                      {item.text && <p className={styles.cardText}>{item.text}</p>}
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          case "testimonials": {
            const heading = propText(props, "heading");
            const items = propItems<TestimonialItem>(props, "items");
            return (
              <section key={section.id} className={styles.sectionInner}>
                {heading && <h2 className={styles.sectionHeading}>{heading}</h2>}
                <div className={styles.grid}>
                  {items.map((item, index) => (
                    <div key={index} className={styles.card}>
                      {item.quote && <p className={styles.quote}>“{item.quote}”</p>}
                      {item.name && <div className={styles.quoteName}>{item.name}</div>}
                      {item.role && <div className={styles.quoteRole}>{item.role}</div>}
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          case "pricing": {
            const heading = propText(props, "heading");
            const items = propItems<PricingItem>(props, "items");
            return (
              <section key={section.id} id="pricing" className={styles.sectionInner}>
                {heading && <h2 className={styles.sectionHeading}>{heading}</h2>}
                <div className={styles.grid}>
                  {items.map((item, index) => (
                    <div key={index} className={styles.card}>
                      {item.name && <h3 className={styles.cardTitle}>{item.name}</h3>}
                      {item.price && <div className={styles.price}>{item.price}</div>}
                      {item.features && (
                        <ul className={styles.priceFeatures}>
                          {item.features
                            .split("\n")
                            .map((line) => line.trim())
                            .filter(Boolean)
                            .map((line, lineIndex) => (
                              <li key={lineIndex}>{line}</li>
                            ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          case "faq": {
            const heading = propText(props, "heading");
            const items = propItems<FaqItem>(props, "items");
            return (
              <section key={section.id} className={styles.sectionInner}>
                {heading && <h2 className={styles.sectionHeading}>{heading}</h2>}
                <div className={styles.faqList}>
                  {items.map((item, index) => (
                    <div key={index} className={styles.faqItem}>
                      {item.q && <p className={styles.faqQ}>{item.q}</p>}
                      {item.a && <p className={styles.faqA}>{item.a}</p>}
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          case "cta": {
            const headline = propText(props, "headline");
            const buttonText = propText(props, "button_text");
            const buttonUrl = propText(props, "button_url");
            return (
              <section key={section.id} className={styles.ctaBand}>
                <div className={styles.sectionInner}>
                  {headline && <h2 className={styles.ctaHeadline}>{headline}</h2>}
                  {buttonText && buttonUrl && (
                    <a className={styles.ctaButton} href={buttonUrl}>
                      {buttonText}
                    </a>
                  )}
                </div>
              </section>
            );
          }

          case "form": {
            const heading = propText(props, "heading");
            const formId = propText(props, "form_id");
            const form = formId ? formsById[formId] : null;
            if (!form) {
              if (!preview) return null;
              return (
                <section key={section.id} id="form" className={styles.sectionInner}>
                  {heading && <h2 className={styles.sectionHeading}>{heading}</h2>}
                  <div className={styles.formWrap}>
                    <div className={styles.form} aria-hidden="true">
                      <label className={styles.field}>
                        <span>Your name *</span>
                        <input type="text" className={styles.input} disabled placeholder="Jane Smith" />
                      </label>
                      <label className={styles.field}>
                        <span>Email *</span>
                        <input type="email" className={styles.input} disabled placeholder="jane@company.com" />
                      </label>
                      <label className={styles.field}>
                        <span>Message</span>
                        <textarea rows={4} className={styles.textarea} disabled />
                      </label>
                      <button type="button" className={styles.formButton} disabled>
                        Submit
                      </button>
                    </div>
                  </div>
                </section>
              );
            }
            return (
              <section key={section.id} id="form" className={styles.sectionInner}>
                {heading && <h2 className={styles.sectionHeading}>{heading}</h2>}
                <div className={styles.formWrap}>
                  {preview ? (
                    <div className={styles.form} aria-hidden="true">
                      <label className={styles.field}>
                        <span>Your name *</span>
                        <input type="text" className={styles.input} disabled placeholder="Jane Smith" />
                      </label>
                      <label className={styles.field}>
                        <span>Email *</span>
                        <input type="email" className={styles.input} disabled placeholder="jane@company.com" />
                      </label>
                      <button type="button" className={styles.formButton} disabled>
                        {publicSubmitLabel(form)}
                      </button>
                    </div>
                  ) : (
                    <PublicFormFields form={form} />
                  )}
                </div>
              </section>
            );
          }

          case "lead_form": {
            const heading = propText(props, "heading");
            if (!preview && !pageId) return null;
            return (
              <section key={section.id} id="form" className={styles.sectionInner}>
                {heading && <h2 className={styles.sectionHeading}>{heading}</h2>}
                <div className={styles.formWrap}>
                  {preview || !pageId ? (
                    <LeadFormPreview section={section} />
                  ) : (
                    <LeadFormFields pageId={pageId} section={section} />
                  )}
                </div>
              </section>
            );
          }

          case "image": {
            const src = safeHttpUrl(propText(props, "src"));
            const alt = propText(props, "alt");
            const href = safeHttpUrl(propText(props, "href"));
            const align = propAlign(props);
            const media = src ? (
              // eslint-disable-next-line @next/next/no-img-element -- external URL image; next/image would need every host allow-listed
              <img
                className={`${styles.imageImg} ${props.rounded !== false ? styles.imageRounded : ""}`}
                src={src}
                alt={alt}
                loading="lazy"
              />
            ) : (
              <div className={styles.mediaPlaceholder}>
                <span>Image — add a URL in settings</span>
              </div>
            );
            return (
              <section key={section.id} className={styles.sectionInner}>
                <div
                  className={styles.mediaRow}
                  style={{
                    justifyContent:
                      align === "left"
                        ? "flex-start"
                        : align === "right"
                          ? "flex-end"
                          : "center",
                  }}
                >
                  <div
                    className={styles.imageFigure}
                    style={{ width: `${imageWidthPercent(props)}%` }}
                  >
                    {href ? (
                      <a className={styles.imageLink} href={href}>
                        {media}
                      </a>
                    ) : (
                      media
                    )}
                  </div>
                </div>
              </section>
            );
          }

          case "video": {
            const embed = parseVideoEmbed(propText(props, "url"));
            return (
              <section key={section.id} className={styles.sectionInner}>
                {embed ? (
                  <div className={styles.videoFrame}>
                    {embed.kind === "iframe" ? (
                      <iframe
                        src={embed.src}
                        title="Video"
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <video src={embed.src} controls preload="metadata" />
                    )}
                  </div>
                ) : (
                  <div
                    className={styles.mediaPlaceholder}
                    style={{
                      maxWidth: 800,
                      margin: "0 auto",
                      aspectRatio: "16 / 9",
                    }}
                  >
                    <span>Video — add a YouTube, Vimeo or MP4 URL in settings</span>
                  </div>
                )}
              </section>
            );
          }

          case "button": {
            const label = propText(props, "label");
            if (!label) return null;
            const href = safeHttpUrl(propText(props, "href"));
            const buttonClass =
              propText(props, "variant") === "outline"
                ? styles.buttonOutline
                : styles.button;
            return (
              <section key={section.id} className={styles.sectionInner}>
                <div style={{ textAlign: propAlign(props) }}>
                  {href ? (
                    <a
                      className={buttonClass}
                      href={href}
                      {...(props.newTab === true
                        ? { target: "_blank", rel: "noopener noreferrer" }
                        : {})}
                    >
                      {label}
                    </a>
                  ) : (
                    <span className={buttonClass} aria-disabled="true">
                      {label}
                    </span>
                  )}
                </div>
              </section>
            );
          }

          case "divider": {
            const spacing = dividerSpacingPx(props);
            return (
              <div
                key={section.id}
                className={styles.dividerWrap}
                style={{ paddingTop: spacing, paddingBottom: spacing }}
              >
                <hr
                  className={styles.dividerLine}
                  style={{ borderTopStyle: propDividerStyle(props) }}
                />
              </div>
            );
          }

          case "spacer": {
            return (
              <div
                key={section.id}
                aria-hidden="true"
                style={{ height: propSpacerHeight(props) }}
              />
            );
          }

          case "columns": {
            // One nesting level only: a columns block inside a
            // column renders nothing (the builder also prevents
            // creating one, and propColumns strips them on read).
            if (depth > 0) return null;
            const ratios = columnsLayoutRatios(props.layout);
            const columns = propColumns(props, ratios.length);
            return (
              <section key={section.id} className={styles.sectionInner}>
                <div
                  className={styles.columnsGrid}
                  style={{
                    gridTemplateColumns: ratios
                      .map((ratio) => `${ratio}fr`)
                      .join(" "),
                    gap: propGap(props),
                  }}
                >
                  {columns.map((children, columnIndex) => (
                    <div key={columnIndex} className={styles.columnsCell}>
                      {children.map((child) => renderSection(child, depth + 1))}
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          default:
            return null;
    }
  }

  return <>{sections.map((section) => renderSection(section, 0))}</>;
}

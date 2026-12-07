
"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  ArrowRight,
  Menu,
  X,
  Plus,
  MoveUpRight,
  Code2,
  BrainCircuit,
  TrendingUp,
  Layers3,
} from "lucide-react";

const services = [
  {
    n: "01",
    icon: Code2,
    title: "Software Engineering",
    desc: "We turn complex ideas into powerful digital products, custom platforms and software built to scale.",
    tags: "WEB APPS  /  SAAS  /  SYSTEMS",
  },
  {
    n: "02",
    icon: BrainCircuit,
    title: "AI & Automation",
    desc: "Intelligent tools and automated workflows that remove friction and give businesses an unfair advantage.",
    tags: "AI TOOLS  /  AUTOMATION  /  INTEGRATION",
  },
  {
    n: "03",
    icon: TrendingUp,
    title: "Organic Growth",
    desc: "Build meaningful attention, attract the right audience and turn content into sustainable growth.",
    tags: "STRATEGY  /  CONTENT  /  SOCIAL",
  },
  {
    n: "04",
    icon: Layers3,
    title: "Digital Experiences",
    desc: "Distinctive interfaces and immersive digital experiences designed to make an impression.",
    tags: "UI/UX  /  INTERACTION  /  MOTION",
  },
];

const projects = [
  {
    number: "01",
    name: "Shohayy OS",
    category: "BUSINESS SOFTWARE",
    description:
      "A voice-first business operating system designed to make everyday business management simpler.",
    visual: "orb",
  },
  {
    number: "02",
    name: "AI Experiments",
    category: "RESEARCH & DEVELOPMENT",
    description:
      "Exploring the possibilities of intelligent systems, AI workflows and emerging technology.",
    visual: "grid",
  },
];

export default function HomeClient({ year }: { year: number }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <main className="tram-page" id="top">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />

      <header className="tram-header">
        <a href="#top" className="brand">
          <span className="brand-symbol">T<span>.</span></span>
          <span className="brand-name">
            TRAM SYSTEMS
            <small>ENGINEERING DIGITAL ADVANTAGE</small>
          </span>
        </a>

        <nav className="desktop-nav">
          <a href="#expertise">Expertise</a>
          <a href="#work">Selected work</a>
          <a href="#studio">The studio</a>
        </nav>

        <a href="#contact" className="header-cta">
          LET&apos;S TALK <ArrowUpRight size={15} />
        </a>

        <button
          className="mobile-toggle"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle navigation"
        >
          {menuOpen ? <X /> : <Menu />}
        </button>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            className="mobile-menu"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
          >
            {[
              ["Expertise", "#expertise"],
              ["Selected work", "#work"],
              ["The studio", "#studio"],
              ["Contact", "#contact"],
            ].map(([label, href]) => (
              <a key={label} href={href} onClick={() => setMenuOpen(false)}>
                {label} <ArrowUpRight size={17} />
              </a>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* HERO */}
      <section className="hero">
        <div className="hero-grid" />

        <div className="hero-topline">
          <span><i /> INDEPENDENT DIGITAL ENGINEERING STUDIO</span>
          <span>EST. FOR WHAT&apos;S NEXT</span>
        </div>

        <div className="hero-content">
          <motion.div
            className="hero-copy"
            initial="hidden"
            animate="visible"
            variants={{
              hidden: {},
              visible: { transition: { staggerChildren: 0.13 } },
            }}
          >
            <motion.p
              className="eyebrow"
              variants={{
                hidden: { opacity: 0, y: 20 },
                visible: { opacity: 1, y: 0 },
              }}
            >
              WE ENGINEER THE FUTURE OF BUSINESS
            </motion.p>

            <motion.h1
              variants={{
                hidden: { opacity: 0, y: 45 },
                visible: {
                  opacity: 1,
                  y: 0,
                  transition: { duration: 1, ease: "easeOut" },
                },
              }}
            >
              BUILD
              <br />
              <span className="headline-outline">BEYOND</span>
              <br />
              <span className="headline-purple">LIMITS.</span>
            </motion.h1>

            <motion.div
              className="hero-bottom"
              variants={{
                hidden: { opacity: 0, y: 20 },
                visible: { opacity: 1, y: 0 },
              }}
            >
              <p>
                We build software, intelligent systems and digital
                experiences that move ambitious businesses forward.
              </p>
              <a href="#work" className="explore-link">
                DISCOVER WHAT WE DO <ArrowDownIcon />
              </a>
            </motion.div>
          </motion.div>

          {/* Original CSS-generated centerpiece */}
          <motion.div
            className="hero-art"
            initial={{ opacity: 0, scale: 0.7, rotate: -12 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 1.5, ease: "easeOut", delay: 0.2 }}
          >
            <div className="art-glow" />
            <div className="art-ring ring-outer" />
            <div className="art-ring ring-middle" />
            <div className="art-ring ring-inner" />
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-core">
              <div className="core-light" />
              <span>T</span>
            </div>
            <div className="art-cross cross-one" />
            <div className="art-cross cross-two" />
            <span className="art-coordinate coordinate-one">23° 42&apos; N</span>
            <span className="art-coordinate coordinate-two">90° 21&apos; E</span>
            <span className="art-caption">IDEAS INTO SYSTEMS.</span>
          </motion.div>
        </div>

        <div className="hero-footer">
          <span>SOFTWARE / AI / DIGITAL GROWTH</span>
          <span className="scroll-indicator"><i /> SCROLL TO EXPLORE</span>
          <span>01 — 04</span>
        </div>
      </section>

      {/* INTRO */}
      <section className="intro-section" id="studio">
        <div className="section-kicker">
          <span>01</span> / THE THINKING
        </div>

        <div className="intro-content">
          <h2>
            THE WORLD DOESN&apos;T
            <br />
            NEED MORE <span>NOISE.</span>
            <br />
            IT NEEDS BETTER
            <br />
            <span className="purple-text">SYSTEMS.</span>
          </h2>

          <div className="intro-aside">
            <div className="aside-line" />
            <p>
              Technology is only powerful when it creates real value.
              We bring engineering, intelligence and creative thinking
              together to solve problems worth solving.
            </p>
            <span>OUR APPROACH — 001</span>
          </div>
        </div>
      </section>

      {/* EXPERTISE */}
      <section className="expertise-section" id="expertise">
        <div className="section-heading">
          <div>
            <div className="section-kicker"><span>02</span> / CAPABILITIES</div>
            <h2>WHAT WE <span>ENGINEER.</span></h2>
          </div>
          <p>
            Different disciplines. One objective.
            Creating meaningful digital advantage.
          </p>
        </div>

        <div className="services-list">
          {services.map((service, index) => {
            const Icon = service.icon;

            return (
              <motion.article
                key={service.n}
                className="service-row"
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.65, delay: index * 0.08 }}
              >
                <span className="service-number">{service.n}</span>
                <div className="service-icon"><Icon size={24} /></div>
                <div className="service-main">
                  <h3>{service.title}</h3>
                  <p>{service.desc}</p>
                  <span>{service.tags}</span>
                </div>
                <ArrowUpRight className="service-arrow" size={23} />
              </motion.article>
            );
          })}
        </div>
      </section>

      {/* WORK */}
      <section className="work-section" id="work">
        <div className="section-heading">
          <div>
            <div className="section-kicker"><span>03</span> / SELECTED WORK</div>
            <h2>MADE TO <span>MATTER.</span></h2>
          </div>
          <p>
            Products, experiments and ideas
            brought to life through engineering.
          </p>
        </div>

        <div className="project-grid">
          {projects.map((project, index) => (
            <motion.article
              key={project.number}
              className="project-card"
              initial={{ opacity: 0, y: 35 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.7, delay: index * 0.12 }}
            >
              <div className={`project-visual ${project.visual}`}>
                {project.visual === "orb" ? (
                  <div className="project-orb">
                    <div />
                    <div />
                    <div />
                    <span>S</span>
                  </div>
                ) : (
                  <div className="project-architecture">
                    {Array.from({ length: 25 }).map((_, i) => (
                      <span key={i} />
                    ))}
                  </div>
                )}
                <span className="project-index">{project.number} / 02</span>
                <span className="project-open"><MoveUpRight size={21} /></span>
              </div>

              <div className="project-info">
                <span>{project.category}</span>
                <h3>{project.name}</h3>
                <p>{project.description}</p>
              </div>
            </motion.article>
          ))}
        </div>
        <div className="work-note">A GROWING COLLECTION — MORE COMING SOON</div>
      </section>

      {/* STATEMENT */}
      <section className="statement-section">
        <div className="statement-glow" />
        <span className="section-kicker"><span>04</span> / THE MINDSET</span>
        <h2>
          DON&apos;T FOLLOW
          <br />
          <span>THE FUTURE.</span>
          <br />
          ENGINEER IT<span className="purple-text">.</span>
        </h2>
        <div className="statement-bottom">
          <span>THINK DIFFERENTLY. BUILD INTENTIONALLY.</span>
          <Plus size={19} />
        </div>
      </section>

      {/* CONTACT */}
      <section className="contact-section" id="contact">
        <div className="section-kicker"><span>05</span> / YOUR NEXT MOVE</div>
        <div className="contact-content">
          <h2>
            HAVE A BIG
            <br />
            <span>IDEA?</span>
          </h2>
          <div className="contact-aside">
            <p>
              Let&apos;s turn your next challenge into something
              extraordinary. Tell us what you&apos;re thinking.
            </p>
            <a href="mailto:hello@tramsystems.com">
              START A CONVERSATION <ArrowUpRight size={18} />
            </a>
          </div>
        </div>
      </section>

      <footer className="tram-footer">
        <a href="#top" className="brand">
          <span className="brand-symbol">T<span>.</span></span>
          <span className="brand-name">
            TRAM SYSTEMS
            <small>ENGINEERING DIGITAL ADVANTAGE</small>
          </span>
        </a>

        <span>INDEPENDENT BY DESIGN.</span>
        <span>© {year} TRAM SYSTEMS</span>
      </footer>
    </main>
  );
}

function ArrowDownIcon() {
  return <ArrowRight size={15} className="arrow-down-icon" />;
}

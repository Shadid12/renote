import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import type { RefObject } from "react";
import { wavePath } from "./retro-art";

gsap.registerPlugin(useGSAP, DrawSVGPlugin, ScrambleTextPlugin, ScrollTrigger, SplitText);

const SCRAMBLE_CHARS = "▚▞▙▟■□01/";

export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const q = gsap.utils.selector(scope);

        // Intro: the sun rises, the headline types up, the notebook drops onto the desk.
        const heading = SplitText.create(".hero-copy h1", { type: "words,chars", mask: "words" });
        const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
        intro
          .from(".sun-band", { drawSVG: "50% 50%", duration: 1.3, stagger: 0.12, ease: "expo.out" })
          .from(
            ".sun-core",
            { scale: 0, transformOrigin: "50% 100%", duration: 0.9, ease: "back.out(2)" },
            "<0.2",
          )
          .from(".sun-rays", { opacity: 0, duration: 1.2 }, "<0.3")
          .from(
            heading.chars,
            { yPercent: 115, rotate: 8, duration: 0.7, stagger: 0.022, ease: "back.out(1.8)" },
            0.15,
          )
          .to(
            ".eyebrow-text",
            {
              duration: 1,
              scrambleText: { text: "{original}", chars: SCRAMBLE_CHARS, speed: 0.6 },
            },
            0.1,
          )
          .from(
            [".hero-description", ".hero-cta", ".hero-footnote", ".hero-explore"],
            { y: 18, opacity: 0, duration: 0.6, stagger: 0.08 },
            0.6,
          )
          .from(
            ".hero-object .note-instrument",
            { y: 90, rotation: -11, opacity: 0, duration: 1.1, ease: "back.out(1.3)" },
            0.35,
          )
          .to(
            ".hero-object .display-text",
            {
              duration: 1.2,
              scrambleText: { text: "{original}", chars: SCRAMBLE_CHARS, speed: 0.5 },
            },
            0.9,
          )
          .from(
            ".hero-object .paper-checkbox.checked",
            { scale: 0, duration: 0.4, ease: "back.out(3)" },
            1.3,
          )
          .from(
            ".hero-object .paper-sticker",
            { scale: 2.4, rotation: -30, opacity: 0, duration: 0.55, ease: "back.out(2.6)" },
            1.45,
          )
          .from([".object-caption", ".object-baseline"], { opacity: 0, y: 8, duration: 0.6 }, 1.1)
          .from(
            ".bauhaus-shape svg",
            { scale: 0, rotation: -90, duration: 0.8, stagger: 0.07, ease: "back.out(2)" },
            0.5,
          );

        // Ambient loops.
        gsap.to(".sun-rays", {
          rotation: 360,
          svgOrigin: "200 210",
          duration: 90,
          repeat: -1,
          ease: "none",
        });
        gsap.to(".sun-core", {
          scale: 1.06,
          transformOrigin: "50% 100%",
          duration: 2.4,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
          delay: 1.2,
        });
        gsap.to(".hero-object .instrument-dial", {
          rotation: 140,
          duration: 5,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
        });
        gsap.to(".hero-dot", {
          opacity: 0,
          duration: 0.55,
          repeat: -1,
          yoyo: true,
          ease: "steps(1)",
          delay: 1.6,
        });
        gsap.to(".landing .status-led", {
          opacity: 0.35,
          duration: 0.9,
          repeat: -1,
          yoyo: true,
          ease: "steps(1)",
          stagger: 0.3,
        });

        q<SVGElement>(".bauhaus-shape svg").forEach((shape, i) => {
          gsap.to(shape, {
            y: gsap.utils.random(-14, 14),
            x: gsap.utils.random(-8, 8),
            rotation: i % 2 ? 24 : -18,
            duration: gsap.utils.random(3.5, 6),
            repeat: -1,
            yoyo: true,
            ease: "sine.inOut",
            delay: 1.2,
          });
        });

        const keyPress = gsap.timeline({ repeat: -1, repeatDelay: 2.6, delay: 2.4 });
        q(".hero-object .instrument-key").forEach((key, i) => {
          keyPress.to(
            key,
            { y: 3, duration: 0.08, yoyo: true, repeat: 1, ease: "power1.inOut" },
            i * 0.35,
          );
        });

        // Oscilloscope trace on the display.
        const wave = q<SVGPathElement>(".hero-object .display-wave path")[0];
        let phase = 0;
        const drawWave = (_time: number, deltaTime: number) => {
          phase += deltaTime * 0.006;
          wave?.setAttribute("d", wavePath(phase, 0.7 + Math.sin(phase * 0.4) * 0.3));
        };
        gsap.ticker.add(drawWave);

        // Marquee that speeds up with scroll velocity, then eases back.
        const marquee = gsap.to(".retro-ticker-track", {
          xPercent: -50,
          duration: 28,
          repeat: -1,
          ease: "none",
        });
        ScrollTrigger.create({
          trigger: ".retro-ticker",
          start: "top bottom",
          end: "bottom top",
          onUpdate: (self) => {
            const boost = gsap.utils.clamp(1, 6, 1 + Math.abs(self.getVelocity()) / 400);
            gsap
              .timeline()
              .to(marquee, { timeScale: boost, duration: 0.15, overwrite: true })
              .to(marquee, { timeScale: 1, duration: 1.2, ease: "power2.out" });
          },
        });

        // The closing statement reveals as it scrolls into view.
        const features = gsap.timeline({
          scrollTrigger: { trigger: ".landing-features", start: "top 85%" },
          defaults: { ease: "power3.out" },
        });
        features.from(".feature-intro h2", { y: 40, opacity: 0, duration: 0.8 }).to(
          ".feature-intro .technical-label",
          {
            duration: 0.9,
            scrambleText: { text: "{original}", chars: SCRAMBLE_CHARS, speed: 0.5 },
          },
          0,
        );

        return () => {
          gsap.ticker.remove(drawWave);
          heading.revert();
        };
      });

      // Pointer parallax only for mice/trackpads.
      mm.add("(prefers-reduced-motion: no-preference) and (pointer: fine)", () => {
        const q = gsap.utils.selector(scope);
        const hero = q<HTMLElement>(".landing-hero")[0];
        if (!hero) return;

        const layers = q<HTMLElement>(".bauhaus-shape").map((el) => ({
          depth: Number(el.dataset.depth ?? 1),
          x: gsap.quickTo(el, "x", { duration: 0.9, ease: "power3.out" }),
          y: gsap.quickTo(el, "y", { duration: 0.9, ease: "power3.out" }),
        }));
        gsap.set(".hero-object", { transformPerspective: 1100 });
        const tiltX = gsap.quickTo(".hero-object", "rotationX", {
          duration: 1,
          ease: "power3.out",
        });
        const tiltY = gsap.quickTo(".hero-object", "rotationY", {
          duration: 1,
          ease: "power3.out",
        });

        const onMove = (event: PointerEvent) => {
          const rect = hero.getBoundingClientRect();
          const nx = (event.clientX - rect.left) / rect.width - 0.5;
          const ny = (event.clientY - rect.top) / rect.height - 0.5;
          layers.forEach((layer) => {
            layer.x(nx * 40 * layer.depth);
            layer.y(ny * 40 * layer.depth);
          });
          tiltY(nx * 8);
          tiltX(ny * -6);
        };
        const onLeave = () => {
          layers.forEach((layer) => {
            layer.x(0);
            layer.y(0);
          });
          tiltX(0);
          tiltY(0);
        };
        hero.addEventListener("pointermove", onMove);
        hero.addEventListener("pointerleave", onLeave);
        return () => {
          hero.removeEventListener("pointermove", onMove);
          hero.removeEventListener("pointerleave", onLeave);
        };
      });
    },
    { scope },
  );
}

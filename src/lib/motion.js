import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/** True when the visitor has asked their device for less movement. */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export { gsap, ScrollTrigger, calm };

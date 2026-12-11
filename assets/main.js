// TRIStudio Homepage — 入场动画（从上到下、从左到右、带水平运动模糊）+ 目录滚动高亮
(() => {
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- 水平运动模糊：每个元素一个 SVG 滤镜，模糊量随速度变化 ----------
  const SVG_NS = "http://www.w3.org/2000/svg";
  const defs = document.createElementNS(SVG_NS, "svg");
  defs.setAttribute("aria-hidden", "true");
  defs.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  document.body.prepend(defs);
  let filterId = 0;

  // 缓动 easeOutQuart：x(p) = 1 - (1-p)^4，速度 ∝ (1-p)^3。
  // 下面的模糊曲线就是按这个速度采样的，保证"越快越糊、停下即清晰"。
  const EASE = "cubic-bezier(.25, 1, .5, 1)";
  const BLUR_KEYS = [0, .1, .2, .35, .5, .7, 1];
  const blurCurve = (max) => BLUR_KEYS.map((p) => `${(max * (1 - p) ** 3).toFixed(2)} 0`).join(";");

  /** 建一个只在水平方向模糊的 SVG 滤镜，模糊量由 SMIL 按时间驱动 */
  function makeBlur(max, delay, duration) {
    const id = `mblur-${filterId++}`;
    const f = document.createElementNS(SVG_NS, "filter");
    f.id = id;
    f.setAttribute("x", "-40%");
    f.setAttribute("y", "-10%");
    f.setAttribute("width", "180%");
    f.setAttribute("height", "120%");
    f.setAttribute("color-interpolation-filters", "sRGB");
    const g = document.createElementNS(SVG_NS, "feGaussianBlur");
    g.setAttribute("stdDeviation", `${max} 0`);
    const a = document.createElementNS(SVG_NS, "animate");
    a.setAttribute("attributeName", "stdDeviation");
    a.setAttribute("values", blurCurve(max));
    a.setAttribute("keyTimes", BLUR_KEYS.join(";"));
    a.setAttribute("dur", `${duration}ms`);
    a.setAttribute("begin", "indefinite");
    a.setAttribute("fill", "freeze");
    g.append(a);
    f.append(g);
    defs.append(f);
    try { a.beginElementAt(delay / 1000); } catch { g.setAttribute("stdDeviation", "0 0"); }
    return { id, filter: f };
  }

  /**
   * 让元素从左侧滑入，同时从左到右逐渐显露，并带有与速度成正比的水平运动模糊。
   * 位移/透明度/显露遮罩用 Web Animations API（掉帧也能停在终态），模糊用 SMIL。
   * @returns {Promise<void>} 动画结束时 resolve
   */
  function sweep(el, { delay = 0, duration = 900, distance, blur: useBlur = false } = {}) {
    el.style.animation = "none"; // 接管 CSS 里的 failsafe
    if (reduce) { el.style.opacity = 1; return Promise.resolve(); }
    const dist = distance ?? Math.min(220, Math.max(90, innerWidth * 0.12));
    // 运动模糊只在落地动画里用，其它页面只做滑入 + 显露，避免视觉负担
    const blur = useBlur ? makeBlur(Math.min(dist / 7, 30), delay, duration) : null;
    Object.assign(el.style, {
      filter: blur ? `url(#${blur.id})` : "",
      maskImage: "linear-gradient(90deg, #000 33.3%, transparent 66.6%)",
      webkitMaskImage: "linear-gradient(90deg, #000 33.3%, transparent 66.6%)",
      maskSize: "300% 100%",
      webkitMaskSize: "300% 100%",
      maskRepeat: "no-repeat",
      webkitMaskRepeat: "no-repeat",
    });
    const anim = el.animate([
      { transform: `translate3d(${-dist}px,0,0)`, opacity: 0, maskPosition: "100% 0", webkitMaskPosition: "100% 0" },
      { opacity: 1, offset: .45 },
      { transform: "translate3d(0,0,0)", opacity: 1, maskPosition: "0% 0", webkitMaskPosition: "0% 0" },
    ], { duration, delay, easing: EASE, fill: "both" });
    return anim.finished.then(() => {
      el.style.opacity = 1;
      for (const k of ["filter", "maskImage", "webkitMaskImage", "maskSize", "webkitMaskSize", "maskRepeat", "webkitMaskRepeat"]) el.style[k] = "";
      anim.cancel();
      blur?.filter.remove();
    });
  }

  const all = (sel) => [...document.querySelectorAll(sel)];
  const isLanding = root.classList.contains("landing");

  if (isLanding) {
    // ---------- 落地动画（约 3 秒）----------
    sessionStorage.setItem("tri-landed", "1");
    const late = all("[data-sweep][data-late]");
    const early = all("[data-sweep]:not([data-late])");
    // 从上到下：三角 → 标题 → 导航（导航内从左到右依次）
    const timeline = [];
    let t = 150;
    early.forEach((el) => {
      const isNav = el.closest(".nav");
      timeline.push(sweep(el, { delay: t, duration: 950, blur: true }));
      t += isNav ? 120 : 380;
    });

    let finished = false;
    const toHome = () => {
      if (finished) return;
      finished = true;
      const swap = () => root.classList.remove("landing");
      if (document.startViewTransition && !reduce) {
        // 只在这一次过渡里给三角 / 标题 / 各导航项命名，跨页面切换时不使用
        root.classList.add("vt-landing");
        document.startViewTransition(swap).finished.finally(() => root.classList.remove("vt-landing"));
      } else swap();
      late.forEach((el, i) => sweep(el, { delay: 450 + i * 160, duration: 900, blur: true }));
    };
    const timer = setTimeout(toHome, 2750);
    // 点击或按键可跳过
    const skip = () => { clearTimeout(timer); early.forEach((el) => el.getAnimations().forEach((a) => a.finish())); toHome(); };
    addEventListener("keydown", skip, { once: true });
    addEventListener("pointerdown", (e) => { if (!e.target.closest("a")) skip(); }, { once: true });
  } else {
    // ---------- 普通页面：同样的扫入，节奏更快 ----------
    // 导航不参与入场（跨页面时它由视图过渡负责移动），只让内容扫入
    all("[data-sweep]")
      .filter((el) => !el.closest(".nav"))
      .forEach((el, i) => sweep(el, { delay: 120 + i * 90, duration: 800 }));
  }

  // ---------- 右侧目录：滚动高亮 + 蓝色竖条跟随 ----------
  const toc = document.querySelector(".toc");
  if (toc) {
    const links = [...toc.querySelectorAll("a")];
    const bar = toc.querySelector(".toc-bar");
    const heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))).filter(Boolean);
    const setActive = (i) => {
      links.forEach((a, j) => a.classList.toggle("is-active", i === j));
      const a = links[i];
      if (!a || !bar) return;
      bar.style.setProperty("--bar-top", `${a.offsetTop}px`);
      bar.style.setProperty("--bar-h", `${a.offsetHeight}px`);
    };
    const update = () => {
      const y = innerHeight * 0.35;
      let idx = 0;
      heads.forEach((h, i) => { if (h.getBoundingClientRect().top < y) idx = i; });
      if (innerHeight + scrollY >= document.body.scrollHeight - 4) idx = heads.length - 1;
      setActive(idx);
    };
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    links.forEach((a) => a.addEventListener("click", (e) => {
      const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
      history.replaceState(null, "", a.hash);
    }));
    update();
  }
})();

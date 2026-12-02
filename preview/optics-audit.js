// Read-only diagnostics for the synthetic preview. Wallpaper contents and app data are excluded.
(() => {
  const doc = document.documentElement;
  const find = selector => document.querySelector(selector);
  const style = selector => getComputedStyle(find(selector));
  function sample() {
    const bg = style('#bg');
    const mask = style('#mask');
    const source = find('#wallSourceCanvas');
    const bounds = node => {
      const {x, y, width, height} = node.getBoundingClientRect();
      return {x, y, width, height};
    };
    const color = selector => style(selector).color;
    return {
      build: find('meta[name=preview-revision]').content,
      standalone: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
      renderer: doc.dataset.optics ?? null,
      rendererDetail: find('#materialMode')?.textContent ?? null,
      requestedRenderer: find('#opticsMode')?.value ?? null,
      appearance: doc.classList.contains('dk') ? 'dark' : 'light',
      surfaceTone: doc.dataset.surfaceTone,
      wallpaper: {
        proof: doc.dataset.proofWall || null,
        native: doc.dataset.wall || null,
        customImage: bg.backgroundImage.startsWith('url('),
        filter: bg.filter, position: bg.backgroundPosition, size: bg.backgroundSize,
        bounds: bounds(find('#bg')),
        sourceBounds: bounds(source),
        sourcePixels: [source.width, source.height]
      },
      mask: {color: mask.backgroundColor, image: mask.backgroundImage, dim: style('html').getPropertyValue('--dim')},
      groups: GlassMaterial.groups,
      colors: {
        homeText: color('#dayNum'), homeSecondary: color('#since'),
        navIdle: color('#tabbar button:not(.on)'), navSelected: color('#tabbar button.on')
      }
    };
  }

  const details = document.createElement('details');
  details.className = 'sec glass';
  details.innerHTML = '<summary>光学诊断</summary><p>切换壁纸或渲染模式后，重新读取当前参数。</p><button class="pill" type="button">读取当前光学状态</button><pre style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>';
  const output = details.querySelector('pre');
  const refresh = () => { output.textContent = JSON.stringify(sample(), null, 2); };
  details.addEventListener('toggle', () => { if (details.open) refresh(); });
  details.querySelector('button').addEventListener('click', refresh);
  find('#page-me .wrap').prepend(details);
})();

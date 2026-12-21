(() => {
  'use strict';

  const CONFIG = window.SITE_CONFIG || {};
  const yen = (n) => `${Math.round(n).toLocaleString('ja-JP')}円`;
  const manYen = (n) => {
    if (Math.abs(n) >= 10000) {
      const man = n / 10000;
      const digits = Number.isInteger(Math.round(man * 10) / 10) ? 0 : 1;
      return `${man.toLocaleString('ja-JP', { maximumFractionDigits: digits })}万円`;
    }
    return yen(n);
  };

  let currentUsdJpy = 155;
  let shareTexts = {};

  // ---- Affiliate URL builders (safe fallback to plain search links) ----
  function buildAmazonSearchUrl(query) {
    const base = `https://www.amazon.co.jp/s?k=${encodeURIComponent(query)}`;
    const tag = (CONFIG.amazonAssociateTag || '').trim();
    return tag ? `${base}&tag=${encodeURIComponent(tag)}` : base;
  }

  function buildRakutenSearchUrl(query) {
    const target = `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(query)}/`;
    const aff = (CONFIG.rakutenAffiliateId || '').trim();
    if (!aff) return target;
    if (aff.startsWith('http://') || aff.startsWith('https://')) {
      return aff.includes('?')
        ? `${aff}&pc=${encodeURIComponent(target)}`
        : `${aff}?pc=${encodeURIComponent(target)}`;
    }
    return `https://hb.afl.rakuten.co.jp/ichiba/${encodeURIComponent(aff)}/?pc=${encodeURIComponent(target)}`;
  }

  function applyMonetizationSlots() {
    const area = document.getElementById('monetization-area');
    const prCard = document.getElementById('featured-pr-card');
    const tipCard = document.getElementById('tip-card');
    const pr = CONFIG.featuredRecommendation || {};
    let visible = 0;

    if (pr.title && pr.url && /^https?:\/\//.test(pr.url)) {
      document.getElementById('featured-pr-badge').textContent = `PR・${pr.badge || 'おすすめ'}`;
      document.getElementById('featured-pr-title').textContent = pr.title;
      document.getElementById('featured-pr-desc').textContent = pr.description || '';
      document.getElementById('featured-pr-link').href = pr.url;
      prCard.hidden = false;
      visible++;
    }

    if (CONFIG.tipUrl && /^https?:\/\//.test(CONFIG.tipUrl)) {
      document.getElementById('tip-link').href = CONFIG.tipUrl;
      tipCard.hidden = false;
      visible++;
    }

    if (visible > 0) area.hidden = false;
  }

  // ---- Tabs ----
  const TAB_IDS = ['tedori', 'subsc', 'fukugyo', 'card', 'cospa'];

  function switchTab(id, pushHash = true) {
    const target = TAB_IDS.includes(id) ? id : 'tedori';
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.setAttribute('aria-selected', String(btn.dataset.tab === target));
    });
    document.querySelectorAll('.tool-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${target}`);
    });
    if (pushHash) {
      history.replaceState(null, '', `#${target}`);
    }
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // ---- Share buttons ----
  document.querySelectorAll('[data-share]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.share;
      const text = shareTexts[key] || '登録不要・完全無料の生活マネー計算ツール';
      const url = `${location.origin}${location.pathname}#${key}`;
      const intent = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
      window.open(intent, '_blank', 'noopener,noreferrer');
    });
  });

  // ---- Tax helper (Japan approximate salary income deduction & progressive tax) ----
  function calcSalaryDeduction(salary) {
    if (salary <= 1900000) return 650000;
    if (salary <= 3600000) return salary * 0.3 + 80000;
    if (salary <= 6600000) return salary * 0.2 + 440000;
    if (salary <= 8500000) return salary * 0.1 + 1100000;
    return 1950000;
  }

  function calcIncomeTaxRateAndTax(taxable) {
    const t = Math.max(0, Math.floor(taxable / 1000) * 1000);
    if (t <= 1950000) return { rate: 0.05, tax: t * 0.05 };
    if (t <= 3300000) return { rate: 0.1, tax: t * 0.1 - 97500 };
    if (t <= 6950000) return { rate: 0.2, tax: t * 0.2 - 427500 };
    if (t <= 9000000) return { rate: 0.23, tax: t * 0.23 - 636000 };
    if (t <= 18000000) return { rate: 0.33, tax: t * 0.33 - 1536000 };
    if (t <= 40000000) return { rate: 0.4, tax: t * 0.4 - 2796000 };
    return { rate: 0.45, tax: t * 0.45 - 4796000 };
  }

  function calcMarginalRate(taxable) {
    return calcIncomeTaxRateAndTax(taxable).rate;
  }

  // ---- Tool 1: 手取り・ふるさと納税 ----
  function updateTedori() {
    const salaryMan = Math.max(0, Number(document.getElementById('tedori-salary').value) || 0);
    const salary = salaryMan * 10000;
    const family = document.getElementById('tedori-family').value;
    const deps = Number(document.getElementById('tedori-dependents').value) || 0;
    const idecoAnnual = (Number(document.getElementById('tedori-ideco').value) || 0) * 12;
    const otherDed = Number(document.getElementById('tedori-other-ded').value) || 0;

    // 社会保険料（概算: 給与の14.5%程度、高所得帯で緩やかに上限）
    const si = Math.min(salary * 0.145, Math.max(salary * 0.11, 1450000));
    const salaryDed = calcSalaryDeduction(salary);
    const earnedIncome = Math.max(0, salary - salaryDed);

    const spouseIncomeDed = family === 'spouse' ? 380000 : 0;
    const spouseResDed = family === 'spouse' ? 330000 : 0;
    const depIncomeDed = deps * 380000;
    const depResDed = deps * 330000;

    const taxableIncome = Math.max(
      0,
      earnedIncome - 480000 - si - spouseIncomeDed - depIncomeDed - idecoAnnual - otherDed
    );
    const { rate: itRate, tax: rawIt } = calcIncomeTaxRateAndTax(taxableIncome);
    const incomeTax = Math.max(0, Math.round(rawIt * 1.021));

    const taxableResident = Math.max(
      0,
      earnedIncome - 430000 - si - spouseResDed - depResDed - idecoAnnual - otherDed
    );
    const residentIncomePortion = Math.floor(taxableResident * 0.1);
    const residentTax = taxableResident > 0 ? residentIncomePortion + 5000 : 0;

    const net = Math.max(0, salary - si - incomeTax - residentTax);
    const netRate = salary > 0 ? (net / salary) * 100 : 0;

    // ふるさと納税 自己負担2,000円上限目安
    const denom = 0.9 - itRate * 1.021;
    const furusatoRaw = denom > 0 ? (residentIncomePortion * 0.2) / denom + 2000 : 0;
    const furusato = Math.max(0, Math.floor(furusatoRaw / 1000) * 1000);

    document.getElementById('tedori-net-year').textContent = manYen(net);
    document.getElementById('tedori-net-month').textContent = yen(net / 12);
    document.getElementById('tedori-rate').textContent = `${netRate.toFixed(1)}%`;
    document.getElementById('tedori-furusato').textContent = yen(furusato);
    document.getElementById('tedori-si').textContent = yen(si);
    document.getElementById('tedori-income-tax').textContent = yen(incomeTax);
    document.getElementById('tedori-resident-tax').textContent = yen(residentTax);

    if (salary > 0) {
      document.getElementById('seg-net').style.width = `${(net / salary) * 100}%`;
      document.getElementById('seg-si').style.width = `${(si / salary) * 100}%`;
      document.getElementById('seg-tax').style.width = `${((incomeTax + residentTax) / salary) * 100}%`;
    }

    document.getElementById('link-furusato-rakuten').href = buildRakutenSearchUrl('ふるさと納税 人気 返礼品');

    shareTexts.tedori = `年収${salaryMan}万円の目安は、手取り${manYen(net)}（月${yen(net / 12)}）・ふるさと納税上限${yen(furusato)}でした。`;
  }

  const salaryInput = document.getElementById('tedori-salary');
  const salaryRange = document.getElementById('tedori-salary-range');
  salaryInput.addEventListener('input', () => {
    const v = Math.min(2000, Math.max(150, Number(salaryInput.value) || 150));
    salaryRange.value = String(v);
    updateTedori();
  });
  salaryRange.addEventListener('input', () => {
    salaryInput.value = salaryRange.value;
    updateTedori();
  });
  ['tedori-family', 'tedori-dependents', 'tedori-ideco', 'tedori-other-ded'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateTedori);
    document.getElementById(id).addEventListener('change', updateTedori);
  });

  // ---- Tool 2: サブスク断捨離・新NISA複利 ----
  const subscItems = [
    { id: 'mobile', name: '大手キャリア → 格安SIMに見直し', meta: '固定費の定番', monthly: 4500, checked: true },
    { id: 'gym', name: 'あまり行っていないジム・習い事', meta: '月1〜2回以下なら要検討', monthly: 8000, checked: false },
    { id: 'video', name: '動画配信サブスク（重複分）', meta: '1〜2本に絞る', monthly: 1490, checked: true },
    { id: 'music', name: '音楽・電子書籍サブスク', meta: '使わない月がある分', monthly: 1080, checked: false },
    { id: 'ai20', name: '海外AIサービス（$20/月）', meta: '為替自動換算', monthly: 3230, usd: 20, checked: false },
    { id: 'coffee', name: 'コンビニ・カフェの無意識買い', meta: '1日約200円×20日', monthly: 4000, checked: true }
  ];

  function renderSubscList() {
    const container = document.getElementById('subsc-list');
    container.innerHTML = '';
    subscItems.forEach((item, idx) => {
      const label = document.createElement('label');
      label.className = 'subsc-item';

      const left = document.createElement('span');
      left.className = 'subsc-item-left';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = item.checked;
      cb.addEventListener('change', () => {
        subscItems[idx].checked = cb.checked;
        updateSubsc();
      });

      const info = document.createElement('span');
      const title = document.createElement('span');
      title.className = 'subsc-item-name';
      title.textContent = item.name;
      const meta = document.createElement('span');
      meta.className = 'subsc-item-meta';
      meta.textContent = item.usd
        ? `$${item.usd}/月 × ${currentUsdJpy.toFixed(2)}円（自動換算）`
        : item.meta;
      info.append(title, meta);

      left.append(cb, info);

      const price = document.createElement('span');
      price.className = 'subsc-item-price';
      price.textContent = `${item.monthly.toLocaleString('ja-JP')}円`;

      label.append(left, price);
      container.appendChild(label);
    });
  }

  function fvMonthly(monthly, annualRate, years) {
    const r = annualRate / 12;
    const n = years * 12;
    if (r === 0) return monthly * n;
    return monthly * ((Math.pow(1 + r, n) - 1) / r);
  }

  function updateSubsc() {
    const monthly = subscItems.filter((i) => i.checked).reduce((s, i) => s + i.monthly, 0);
    const ratePct = Number(document.getElementById('subsc-yield').value) || 5;
    document.getElementById('subsc-yield-label').textContent = `${ratePct.toFixed(1)}%`;

    const r = ratePct / 100;
    const y5 = fvMonthly(monthly, r, 5);
    const y10 = fvMonthly(monthly, r, 10);
    const y20 = fvMonthly(monthly, r, 20);
    const maxV = Math.max(y20, 1);

    document.getElementById('subsc-monthly').textContent = yen(monthly);
    document.getElementById('subsc-yearly').textContent = yen(monthly * 12);
    document.getElementById('subsc-5y').textContent = manYen(y5);
    document.getElementById('subsc-10y').textContent = manYen(y10);
    document.getElementById('subsc-20y').textContent = manYen(y20);

    document.getElementById('subsc-bar-5y').style.width = `${(y5 / maxV) * 100}%`;
    document.getElementById('subsc-bar-10y').style.width = `${(y10 / maxV) * 100}%`;
    document.getElementById('subsc-bar-20y').style.width = `${monthly > 0 ? 100 : 0}%`;

    const principal20 = monthly * 12 * 20;
    const gain20 = Math.max(0, y20 - principal20);
    document.getElementById('subsc-verdict').innerHTML =
      monthly > 0
        ? `20年間の積立元本 <strong>${manYen(principal20)}</strong> に対し、運用益の目安は <strong>+${manYen(gain20)}</strong>（年利${ratePct.toFixed(1)}%の非課税複利試算）。「月${yen(monthly)}」は意外と大きな差になります。`
        : '見直したい項目にチェックを入れると、新NISA等で運用した場合の将来額が計算されます。';

    shareTexts.subsc = `固定費を月${yen(monthly)}見直すと、年利${ratePct.toFixed(1)}%複利で20年後に約${manYen(y20)}になる試算でした。`;
  }

  document.getElementById('subsc-yield').addEventListener('input', updateSubsc);
  document.getElementById('subsc-add-btn').addEventListener('click', () => {
    const nameEl = document.getElementById('subsc-custom-name');
    const priceEl = document.getElementById('subsc-custom-price');
    const name = nameEl.value.trim();
    const price = Number(priceEl.value);
    if (!name || !price || price <= 0) return;
    subscItems.push({ id: `c_${Date.now()}`, name, meta: '追加した項目', monthly: Math.round(price), checked: true });
    nameEl.value = '';
    priceEl.value = '';
    renderSubscList();
    updateSubsc();
  });

  // ---- Tool 3: 副業税金・20万円ルール判定 ----
  function updateFukugyo() {
    const mainSalary = (Number(document.getElementById('fuku-salary').value) || 0) * 10000;
    const rev = Math.max(0, Number(document.getElementById('fuku-rev').value) || 0);
    const exp = Math.max(0, Number(document.getElementById('fuku-exp').value) || 0);
    const blueDed = Number(document.getElementById('fuku-type').value) || 0;

    const profit = rev - exp;
    const taxableSide = Math.max(0, profit - blueDed);

    const mainEarned = Math.max(0, mainSalary - calcSalaryDeduction(mainSalary));
    const mainSi = Math.min(mainSalary * 0.145, Math.max(mainSalary * 0.11, 1450000));
    const baseTaxable = Math.max(0, mainEarned - 480000 - mainSi);

    const marginal = calcMarginalRate(baseTaxable + taxableSide * 0.5);
    const extraIncomeTax = Math.max(0, Math.round(calcIncomeTaxRateAndTax(baseTaxable + taxableSide).tax * 1.021 - calcIncomeTaxRateAndTax(baseTaxable).tax * 1.021));
    const extraResidentTax = Math.max(0, Math.round(taxableSide * 0.1));
    const totalTax = extraIncomeTax + extraResidentTax;
    const takehome = profit - totalTax;

    const hero = document.getElementById('fuku-hero');
    const statusLabel = document.getElementById('fuku-status-label');
    const advice = document.getElementById('fuku-advice');

    hero.classList.remove('amber', 'danger');
    if (profit <= 0) {
      hero.classList.add('danger');
      statusLabel.textContent = '赤字のため追加の税金は発生しません';
      advice.innerHTML = '経費が売上を上回っています。領収書・レシートは保管しておきましょう。';
    } else if (taxableSide > 200000) {
      hero.classList.add('amber');
      statusLabel.textContent = '所得税の確定申告が必要です（所得20万円超）';
      advice.innerHTML = `副業の控除後所得が20万円を超えているため、原則として翌年2〜3月に<strong>確定申告</strong>が必要です。想定限界所得税率は約 <strong>${Math.round(marginal * 100)}%</strong>。納税資金として <strong>${yen(totalTax)}</strong> を取り分けておくと安心です。`;
    } else {
      statusLabel.textContent = '20万円以下のため所得税の確定申告は原則不要';
      advice.innerHTML = '給与所得者で副業所得が20万円以下の場合、所得税の確定申告は原則不要です。ただし<strong>住民税の申告はお住まいの自治体で原則必要</strong>な点と、医療費控除やふるさと納税で確定申告をする場合は副業所得も合算が必要になる点にご注意ください。';
    }

    document.getElementById('fuku-takehome').textContent = yen(takehome);
    document.getElementById('fuku-tax-total').textContent = yen(totalTax);
    document.getElementById('fuku-profit').textContent = yen(profit);
    document.getElementById('fuku-taxable').textContent = yen(taxableSide);
    document.getElementById('fuku-itax').textContent = yen(extraIncomeTax);
    document.getElementById('fuku-rtax').textContent = yen(extraResidentTax);

    shareTexts.fukugyo = `副業売上${yen(rev)}（経費${yen(exp)}）の試算：税金目安${yen(totalTax)}・手残り${yen(takehome)}でした。`;
  }

  ['fuku-salary', 'fuku-rev', 'fuku-exp', 'fuku-type'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateFukugyo);
    document.getElementById(id).addEventListener('change', updateFukugyo);
  });

  // ---- Tool 4: クレカ年会費 分岐点 ----
  function updateCard() {
    const feeA = Number(document.getElementById('card-a-fee').value) || 0;
    const rateA = (Number(document.getElementById('card-a-rate').value) || 0) / 100;
    const feeB = Number(document.getElementById('card-b-fee').value) || 0;
    const rateB = (Number(document.getElementById('card-b-rate').value) || 0) / 100;
    const perkB = Number(document.getElementById('card-b-perk').value) || 0;
    const monthlySpend = Number(document.getElementById('card-spend').value) || 0;
    const annualSpend = monthlySpend * 12;

    const netA = annualSpend * rateA - feeA;
    const netB = annualSpend * rateB + perkB - feeB;
    const rateDiff = rateB - rateA;
    const fixedGap = feeB - perkB - feeA;

    const hero = document.getElementById('card-hero');
    const beYearEl = document.getElementById('card-breakeven-year');
    const beMonthEl = document.getElementById('card-breakeven-month');
    const verdict = document.getElementById('card-verdict');

    hero.classList.remove('amber', 'danger');
    if (fixedGap <= 0 && rateDiff >= 0) {
      beYearEl.textContent = '0円';
      beMonthEl.textContent = '利用額にかかわらずカードBの方がお得です';
    } else if (rateDiff <= 0) {
      hero.classList.add('danger');
      beYearEl.textContent = '元が取れません';
      beMonthEl.textContent = 'カードBの還元率がA以下のため、ポイント差では年会費差を回収できません';
    } else {
      const beYear = fixedGap / rateDiff;
      beYearEl.textContent = manYen(beYear);
      beMonthEl.textContent = `月あたり約 ${yen(beYear / 12)} の利用で元が取れます`;
    }

    const diff = netB - netA;
    const maxAbs = Math.max(Math.abs(netA), Math.abs(netB), 1000);
    document.getElementById('card-a-net').textContent = yen(netA);
    document.getElementById('card-b-net').textContent = yen(netB);
    document.getElementById('card-bar-a').style.width = `${Math.max(0, (netA / maxAbs) * 100)}%`;
    document.getElementById('card-bar-b').style.width = `${Math.max(0, (netB / maxAbs) * 100)}%`;

    if (diff > 0) {
      verdict.innerHTML = `月${yen(monthlySpend)}利用なら、<strong>カードBが年間 +${yen(diff)} お得</strong>になります。`;
    } else if (diff < 0) {
      verdict.innerHTML = `月${yen(monthlySpend)}利用なら、<strong>カードAの方が年間 +${yen(-diff)} お得</strong>です。特典を確実に使い切れない場合は年会費無料カードが有利です。`;
    } else {
      verdict.innerHTML = '現在の利用額では、カードAとカードBの実質メリットはほぼ同じです。';
    }

    shareTexts.card = `クレカ比較の結果、損益分岐点は${beYearEl.textContent}。今の決済額だと${diff >= 0 ? `カードBが+${yen(diff)}` : `カードAが+${yen(-diff)}`}お得でした。`;
  }

  ['card-a-fee', 'card-a-rate', 'card-b-fee', 'card-b-rate', 'card-b-perk', 'card-spend'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateCard);
  });

  // ---- Tool 5: 時給換算＆1回コスト ----
  function updateCospa() {
    const name = document.getElementById('cospa-name').value.trim() || 'おすすめアイテム';
    const price = Math.max(0, Number(document.getElementById('cospa-price').value) || 0);
    const wage = Math.max(1, Number(document.getElementById('cospa-wage').value) || 1);
    const freq = Math.max(0.1, Number(document.getElementById('cospa-freq').value) || 0.1);
    const years = Math.max(0.1, Number(document.getElementById('cospa-years').value) || 0.1);

    const totalUses = freq * 52 * years;
    const perUse = price / totalUses;
    const hours = price / wage;
    const perDay = price / (years * 365);
    const perMonth = price / (years * 12);

    document.getElementById('cospa-per-use').textContent = yen(perUse);
    document.getElementById('cospa-total-uses').textContent = `${Math.round(totalUses).toLocaleString('ja-JP')}回`;
    document.getElementById('cospa-hours').textContent = `${hours.toFixed(1)}時間`;
    document.getElementById('cospa-per-day').textContent = yen(perDay);
    document.getElementById('cospa-per-month').textContent = yen(perMonth);

    const hero = document.getElementById('cospa-hero');
    const verdict = document.getElementById('cospa-verdict');
    hero.classList.remove('amber', 'danger');
    if (perUse <= 100) {
      verdict.innerHTML = `<strong>高コスパの買い物候補です。</strong>1回あたり ${yen(perUse)} なので、毎日〜週数回ストレスを減らしてくれるなら満足度は高くなりやすいです。`;
    } else if (perUse <= 500) {
      hero.classList.add('amber');
      verdict.innerHTML = `<strong>まずまずのバランス。</strong>労働 <strong>${hours.toFixed(1)}時間</strong> 分の価値があるか、購入前に「1週間寝かせる」のもおすすめです。`;
    } else {
      hero.classList.add('danger');
      verdict.innerHTML = `<strong>やや割高（使用頻度注意）。</strong>1回あたり ${yen(perUse)} になります。レンタル・中古品・下位モデルとの比較を検討してみてください。`;
    }

    document.getElementById('link-cospa-amazon').href = buildAmazonSearchUrl(name);
    document.getElementById('link-cospa-rakuten').href = buildRakutenSearchUrl(name);

    shareTexts.cospa = `${name}（${yen(price)}）を換算したら、1回あたり${yen(perUse)}・労働${hours.toFixed(1)}時間分でした。`;
  }

  ['cospa-name', 'cospa-price', 'cospa-wage', 'cospa-freq', 'cospa-years'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateCospa);
  });

  // ---- Load Daily FX JSON ----
  async function loadDailyRates() {
    try {
      const res = await fetch('./data/daily-rates.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = await res.json();
      currentUsdJpy = Number(d.usdJpy) || currentUsdJpy;

      document.getElementById('fx-usd').textContent = `${Number(d.usdJpy).toFixed(2)}円`;
      document.getElementById('fx-eur').textContent = `${Number(d.eurJpy).toFixed(2)}円`;
      document.getElementById('fx-ai20').textContent = yen(20 * currentUsdJpy);
      document.getElementById('fx-updated').textContent = `自動更新: ${d.updatedAt}（${d.source}）`;

      const aiItem = subscItems.find((i) => i.id === 'ai20');
      if (aiItem) aiItem.monthly = Math.round(20 * currentUsdJpy);
      renderSubscList();
      updateSubsc();

      const tbody = document.getElementById('fx-services-body');
      tbody.innerHTML = '';
      (d.usdServices || []).forEach((s) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${s.name}</strong></td>
          <td>${s.category}</td>
          <td class="num">$${Number(s.usd).toFixed(0)}</td>
          <td class="num">${yen(s.jpyMonthly)}</td>
          <td class="num">${yen(s.jpyYearly)}</td>
        `;
        tbody.appendChild(tr);
      });
    } catch {
      document.getElementById('fx-updated').textContent = 'オフライン目安レート表示中';
      document.getElementById('fx-usd').textContent = `${currentUsdJpy.toFixed(2)}円`;
      document.getElementById('fx-eur').textContent = '—';
      document.getElementById('fx-ai20').textContent = yen(20 * currentUsdJpy);
      document.getElementById('fx-services-body').innerHTML =
        '<tr><td colspan="5">為替データを取得できませんでした（GitHub Actions の毎日更新で最新化されます）。</td></tr>';
    }
  }

  // ---- Init ----
  applyMonetizationSlots();
  renderSubscList();
  updateTedori();
  updateSubsc();
  updateFukugyo();
  updateCard();
  updateCospa();
  loadDailyRates();

  const initialHash = location.hash.replace('#', '');
  if (TAB_IDS.includes(initialHash)) switchTab(initialHash, false);
  window.addEventListener('hashchange', () => {
    const h = location.hash.replace('#', '');
    if (TAB_IDS.includes(h)) switchTab(h, false);
  });
})();

/**
 * Shared UMD LaTeX-to-Unicode Sanitizer for Eduassist
 * Works seamlessly in both Node.js (Vercel /api/assist.js) and Browser (js/ai.js).
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.EduAssistLatex = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function sanitizeLatexToUnicode(input) {
    if (typeof input !== 'string' || !input) return '';

    const convertMathBody = (expr) => {
      let s = String(expr);
      s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/g, '$1');
      s = s.replace(/\\(?:left|right)\b/g, '');
      for (let i = 0; i < 3; i++) {
        s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, (_, num, den) => {
          const n = num.trim().length <= 3 && !/[+\-\s]/.test(num.trim()) ? num.trim() : `(${num.trim()})`;
          const d = den.trim().length <= 3 && !/[+\-\s]/.test(den.trim()) ? den.trim() : `(${den.trim()})`;
          return `${n}/${d}`;
        });
      }
      s = s.replace(/\\sqrt\{([^{}]+)\}/g, (_, inner) =>
        inner.trim().length === 1 ? `√${inner.trim()}` : `√(${inner.trim()})`
      );
      [
        [/\\times\b/g, '×'], [/\\cdot\b/g, '·'], [/\\div\b/g, '÷'], [/\\pm\b/g, '±'],
        [/\\approx\b/g, '≈'], [/\\neq\b/g, '≠'], [/\\leq?\b/g, '≤'], [/\\geq?\b/g, '≥'],
        [/\\Rightarrow\b/g, '⇒'], [/\\(?:to|rightarrow)\b/g, '→'], [/\\infty\b/g, '∞'],
        [/\\partial\b/g, '∂'], [/\\int\b/g, '∫'], [/\\sum\b/g, 'Σ'], [/\\pi\b/g, 'π'],
        [/\\lambda\b/g, 'λ'], [/\\theta\b/g, 'θ'], [/\\phi\b/g, 'φ'], [/\\mu\b/g, 'µ'],
        [/\\Omega\b/g, 'Ω'], [/\\omega\b/g, 'ω'], [/\\alpha\b/g, 'α'], [/\\beta\b/g, 'β'],
        [/\\Delta\b/g, 'Δ'], [/\\angle\b/g, '∠'], [/\^\\circ|\\circ\b/g, '°']
      ].forEach(([re, ch]) => {
        s = s.replace(re, ch);
      });

      const supMap = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', n: 'ⁿ', '+': '⁺', '-': '⁻' };
      const subMap = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', n: 'ₙ' };
      s = s.replace(/\^\{([^{}]+)\}/g, (_, grp) =>
        grp.split('').every((c) => supMap[c]) ? grp.split('').map((c) => supMap[c]).join('') : `^(${grp})`
      );
      s = s.replace(/\^([0-9n+-])\b/g, (_, c) => supMap[c] || `^${c}`);
      s = s.replace(/_\{([^{}]+)\}/g, (_, grp) =>
        grp.split('').every((c) => subMap[c]) ? grp.split('').map((c) => subMap[c]).join('') : `_${grp}`
      );
      s = s.replace(/_([0-9n])\b/g, (_, c) => subMap[c] || `_${c}`);
      return s.replace(/\\([%$&#_])/g, '$1').trim();
    };

    let out = input;
    out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_, body) => convertMathBody(body));
    out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_, body) => convertMathBody(body));
    out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_, body) => convertMathBody(body));
    out = out.replace(/(?<!\\)\$([^$\n]{1,180}?)\$/g, (full, body) => {
      const trimmed = body.trim();
      const isMath =
        /\\[a-zA-Z]+|[=^_{}<>+\-*/×÷πλθΩµ√∫Σ∂]/.test(trimmed) ||
        /^[a-zA-Z](?:[₀-₉⁰-⁹n])?$/.test(trimmed);
      return isMath ? convertMathBody(trimmed) : full;
    });

    if (/\\(?:frac|sqrt|times|lambda|pi|theta|Omega|mu|rightarrow|Rightarrow|leq|geq)/.test(out)) {
      out = convertMathBody(out);
    }

    return out;
  }

  return { sanitizeLatexToUnicode };
});

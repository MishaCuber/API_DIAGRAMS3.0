// --- Number Formatting ---
const ruLocale = d3.formatLocale({
    "decimal": ",",
    "thousands": "\u00A0",
    "grouping": [3],
    "currency": ["", " руб."],
    "percent": "%"
});

export const customFormat = ruLocale.format;

export function getScaledNumber(num) {
    if (num == null || isNaN(num)) return { value: 0, suffix: '', divisor: 1 };
    const absNum = Math.abs(num);
    if (absNum >= 1e6) return { value: num / 1e6, suffix: 'млн.', divisor: 1e6 };
    if (absNum >= 1e3) return { value: num / 1e3, suffix: 'тыс.', divisor: 1e3 };
    return { value: num, suffix: '', divisor: 1 };
}

export function formatForDisplay(num) {
    const scaled = getScaledNumber(num);
    const formatSpecifier = scaled.divisor === 1 ? ",.0f" : ".1f";
    return customFormat(formatSpecifier)(scaled.value) + ' ' + scaled.suffix;
}


// --- Data Exporting ---
export function copyToClipboard(text, element) {
    if (!navigator.clipboard) {
        alert('Ваш браузер не поддерживает копирование в буфер обмена.');
        return;
    }
    navigator.clipboard.writeText(text).then(() => {
        const originalText = element.textContent;
        element.textContent = '✓';
        element.classList.add('copied');
        setTimeout(() => {
            element.textContent = originalText;
            element.classList.remove('copied');
        }, 1500);
    }).catch(err => {
        console.error('Ошибка копирования: ', err);
        alert('Не удалось скопировать данные.');
    });
}

export function formatAsTSV(data, header) {
    const rows = data.map(d => `${d.label}\t${d.value}`);
    return header + '\n' + rows.join('\n');
}

export function formatAsCSV(data, header) {
    const escapeCSV = (str) => `"${String(str).replace(/"/g, '""')}"`;
    const rows = data.map(d => `${escapeCSV(d.label)},${escapeCSV(d.value)}`);
    return header + '\n' + rows.join('\n');
}

export function formatAsJSON(data) {
    return JSON.stringify(data, null, 2);
}


// --- D3 Charting Helpers ---
export function getNiceDomain(values) {
    if (!values || !values.length) return [0, 1];
    let [minVal, maxVal] = d3.extent(values);
    if (minVal === undefined || maxVal === undefined) return [0, 1];
    if (minVal === maxVal) {
        return maxVal === 0 ? [0, 1] : [0, maxVal * 1.2];
    }
    const tempScale = d3.scaleLinear().domain([0, maxVal]).nice();
    return tempScale.domain();
}

export function generateNiceTicks(min, max, targetCount) {
    const range = max - min;
    if (range === 0) return [min];
    const roughStep = range / (targetCount - 1);
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const multipliers = [10, 5, 2.5, 2, 1, 0.5, 0.25, 0.2, 0.1];
    let bestStep = magnitude * 10;
    let minError = Infinity;

    multipliers.forEach(m => {
        const currentStep = magnitude * m;
        if (currentStep === 0) return;
        const remainder = range % currentStep;
        const tickCountError = Math.abs((range / currentStep) - (targetCount - 1));
        const currentError = remainder * 1000 + tickCountError; 
        if (currentError < minError) {
            minError = currentError;
            bestStep = currentStep;
        }
    });
    
    const tickCount = Math.round(range / bestStep) + 1;
    const ticks = Array.from({ length: tickCount }, (_, i) => min + i * bestStep);
    ticks[ticks.length - 1] = max;
    return ticks;
}
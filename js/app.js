import { loadDataFromAPI } from './dataLoader.js';
import { initFilters, updateFiltersAndSaveHistory } from './filters.js';
import { drawBarChart } from './charts/barChart.js';
import { drawPieChart } from './charts/pieChart.js';
import { drawMapChart } from './charts/mapChart.js';
import { copyToClipboard, formatAsTSV, formatAsCSV, formatAsJSON } from './utils.js';

// --- Global Settings & State ---
const DASHBOARD_VERSION = '2.0.0';
const STORAGE_KEY = 'dashboardSettings_Housing_10208100004';
const years = [2023, 2022, 2021, 2020, 2019];
const currentYear = 2023;

const regionCodes = {
    "BYBR": "Брестская обл.", "BYHO": "Гомельская обл.", "BYHR": "Гродненская обл.",
    "BYMA": "Могилевская обл.", "BYMI": "Минская обл.", "BYVI": "Витебская обл.", "BYHM": "г.Минск"
};

const fundingSources = [
    "Средства населения", "Кредиты банков", "Собств. средства организаций", 
    "Респ. бюджет", "Местные бюджеты", "Другие источники"
];
const fundingSourceColors = ["#4e79a7", "#f28e2c", "#e15759", "#76b7b2", "#b07aa1", "#59a14f"];

// Global state variables, will be exposed via window.dashboard
let rawData = {};
let activeFilters = {
    year: { value: null, source: null, isActive: false },
    region: { value: null, source: null, isActive: false },
    fundingSource: { value: null, source: null, isActive: false },
};
let isPulsating = false;
let pulsationTimeout = null;
let chartRenderOrder = ['bar', 'map', 'pie'];
let belarusGeoData = null;

const tooltip = d3.select(".tooltip");

// --- Initialization ---
async function init() {
    try {
        console.log("LOG: Initializing dashboard...");
        d3.select("#dashboard-title").text("Общая площадь жилых домов, введенных в эксплуатацию, м.кв.");

        // Expose global object for modules to share state
        window.dashboard = {
            rawData,
            activeFilters,
            isPulsating,
            chartRenderOrder,
            belarusGeoData,
            years,
            currentYear,
            regionCodes,
            fundingSources,
            fundingSourceColors,
            tooltip,
            updateFiltersAndSaveHistory,
            stopPulsation
        };

        loadSettings();
        initFilters(updateCharts);
        
        // Fetch geo and API data in parallel
        const [geoData, loadedData] = await Promise.all([
            d3.json('data/belarus-geo.json'),
            loadDataFromAPI()
        ]);
        
        window.dashboard.belarusGeoData = geoData;
        window.dashboard.rawData = loadedData;
        
        renderChartsInOrder();
        updateCharts();
        setupEventHandlers();

        console.log("LOG: Dashboard initialized successfully.");
        
    } catch (error) {
        console.error("FATAL: Dashboard initialization failed.", error);
        d3.select('.charts-layout-container').html(`<p class="error-message">Ошибка инициализации дашборда.<br>Не удалось загрузить данные.</p>`);
    }
}

// --- Chart Rendering & DOM Management ---
function createChartContainers() {
    const chartsContainer = d3.select(".charts-layout-container");
    chartsContainer.html("");

    chartsContainer.append("div")
        .attr("class", "chart-container")
        .attr("id", "bar-chart-wrapper")
        .html(getChartHTML('bar', 'Динамика по годам'));
        
    chartsContainer.append("div")
        .attr("class", "chart-container")
        .attr("id", "map-chart-wrapper")
        .html(getChartHTML('map', 'Структура по регионам Республики Беларусь'));

    chartsContainer.append("div")
        .attr("class", "chart-container")
        .attr("id", "pie-chart-wrapper")
        .html(getChartHTML('pie', 'Структура по источникам финансирования'));

    setupChartEventHandlers();
}

function getChartHTML(type, title) {
    return `
        <div class="chart-title-wrapper">
            <h2 class="chart-title">${title}</h2>
            <div class="chart-order-controls">
                <button class="order-btn" data-chart="${type}" data-direction="left" title="Переместить влево">←</button>
                <button class="order-btn" data-chart="${type}" data-direction="right" title="Переместить вправо">→</button>
            </div>
        </div>
        <div class="chart-meta-controls">
            <div id="incoming-filters-${type}" class="incoming-filters"></div>
            <div class="export-wrapper">
                <span class="export-label">копировать данные</span>
                <div class="export-buttons">
                    <button class="export-btn" data-chart="${type}" data-format="xls">xls</button>
                    <button class="export-btn" data-chart="${type}" data-format="csv">csv</button>
                    <button class="export-btn" data-chart="${type}" data-format="json">json</button>
                </div>
            </div>
        </div>
        <div id="${type}-chart-container" class="chart-area-${type}"></div>
        <div id="${type}-legend"></div>
    `;
}

function renderChartsInOrder() {
    createChartContainers();
    const container = d3.select('.charts-layout-container');
    
    chartRenderOrder.forEach((chartType, index) => {
        const chartWrapper = container.select(`#${chartType}-chart-wrapper`);
        if (chartWrapper.node()) {
            chartWrapper.style('order', index);
            updateOrderButtons(chartWrapper.node(), index);
        }
    });
}

function updateCharts() {
    console.log("LOG: Updating all charts...");
    if (Object.keys(window.dashboard.rawData).length === 0) return;
    drawBarChart();
    drawPieChart();
    drawMapChart();
    updateAllIncomingFilters();
}

// --- Event Handlers ---
function setupEventHandlers() {
    d3.select("#highlightInteractiveBtn").on("click", togglePulsation);
}

function setupChartEventHandlers() {
    d3.selectAll('.export-btn').on('click', function() {
        const chartType = d3.select(this).attr('data-chart');
        const formatType = d3.select(this).attr('data-format');
        exportChartData(chartType, formatType, this);
    });

    d3.selectAll('.order-btn').on('click', function() {
        const chartType = d3.select(this).attr('data-chart');
        const direction = d3.select(this).attr('data-direction');
        moveChart(chartType, direction);
    });
}

// --- Local Storage Settings ---
function saveSettings() {
    try {
        const settings = {
            version: DASHBOARD_VERSION,
            chartOrder: chartRenderOrder,
            // filters are not saved to persist across sessions
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (e) {
        console.error("Could not save settings to localStorage", e);
    }
}

function loadSettings() {
    try {
        const savedSettings = localStorage.getItem(STORAGE_KEY);
        if (savedSettings) {
            const settings = JSON.parse(savedSettings);
            if (settings.version === DASHBOARD_VERSION && settings.chartOrder) {
                chartRenderOrder = settings.chartOrder;
                window.dashboard.chartRenderOrder = settings.chartOrder;
            }
        }
    } catch (e) {
        console.error("Could not load settings from localStorage", e);
    }
}

// --- Feature Logic (Highlight, Export, Reorder) ---
function togglePulsation() {
    isPulsating ? stopPulsation() : startPulsation();
}

function startPulsation() {
    isPulsating = true;
    window.dashboard.isPulsating = true;
    const totalAnimationTime = 5000;

    d3.select("#pulsation-progress-bar").style("width", "100%").transition().duration(totalAnimationTime).ease(d3.easeLinear).style("width", "0%");
    d3.selectAll(".bar, .pie-slice-stroke, .region-path").classed("global-highlight-animated", true);
    pulsationTimeout = setTimeout(stopPulsation, totalAnimationTime);
}

function stopPulsation() {
    if (!isPulsating) return;
    clearTimeout(pulsationTimeout);
    isPulsating = false;
    window.dashboard.isPulsating = false;
    d3.select("#pulsation-progress-bar").interrupt().style("width", "0%");
    d3.selectAll(".global-highlight-animated").classed("global-highlight-animated", false);
    updateCharts();
}

function moveChart(chartType, direction) {
    const currentIndex = chartRenderOrder.indexOf(chartType);
    let newIndex = currentIndex;

    if (direction === 'left' && currentIndex > 0) newIndex--;
    else if (direction === 'right' && currentIndex < chartRenderOrder.length - 1) newIndex++;
    
    if (newIndex !== currentIndex) {
        [chartRenderOrder[currentIndex], chartRenderOrder[newIndex]] = [chartRenderOrder[newIndex], chartRenderOrder[currentIndex]];
        renderChartsInOrder();
        saveSettings();
    }
}

function updateOrderButtons(container, index) {
    const leftBtn = d3.select(container).select('[data-direction="left"]');
    const rightBtn = d3.select(container).select('[data-direction="right"]');
    leftBtn.classed('disabled', index === 0).property('disabled', index === 0);
    rightBtn.classed('disabled', index === chartRenderOrder.length - 1).property('disabled', index === chartRenderOrder.length - 1);
}

function exportChartData(chartType, formatType, element) {
    const data = getChartDataForExport(chartType);
    const header = 'Категория\tЗначение (м.кв.)';
    let formattedString;
    switch (formatType) {
        case 'xls': formattedString = formatAsTSV(data, header); break;
        case 'csv': formattedString = formatAsCSV(data, header.replace('\t', ',')); break;
        case 'json': formattedString = formatAsJSON(data); break;
        default: formattedString = '';
    }
    copyToClipboard(formattedString, element);
}

function getChartDataForExport(chartType) {
    // This logic duplicates the getChartData functions in each chart file,
    // which is necessary to format it for export.
    if (chartType === 'bar') {
        return years.map(year => {
            let value = 0;
            const yearData = rawData.commissionedArea[year];
            if(!yearData) return { label: year, value: 0 };
            const regionsToSum = (activeFilters.region.isActive && activeFilters.region.source !== 'barChart') ? [activeFilters.region.value] : Object.keys(yearData);
            const sourceFilter = activeFilters.fundingSource;
            if (sourceFilter.isActive && sourceFilter.source !== 'barChart') {
                regionsToSum.forEach(r => { value += yearData[r]?.bySource[sourceFilter.value] || 0; });
            } else {
                regionsToSum.forEach(r => { value += yearData[r]?.total || 0; });
            }
            return { label: year, value: Math.round(value) };
        });
    }
    if (chartType === 'pie') {
        const yearToUse = activeFilters.year.isActive ? activeFilters.year.value : currentYear;
        const yearData = rawData.commissionedArea[yearToUse];
        if (!yearData) return [];
        const regionsToSum = activeFilters.region.isActive ? [activeFilters.region.value] : Object.keys(yearData);
        const dataBySource = {};
        fundingSources.forEach(source => {
            dataBySource[source] = 0;
            regionsToSum.forEach(r => { dataBySource[source] += yearData[r]?.bySource[source] || 0; });
        });
        return Object.entries(dataBySource).map(([label, value]) => ({ label, value: Math.round(value) }));
    }
    if (chartType === 'map') {
        const yearToUse = activeFilters.year.isActive ? activeFilters.year.value : currentYear;
        const yearData = rawData.commissionedArea[yearToUse];
        if (!yearData) return [];
        return Object.keys(regionCodes).map(regionId => {
            let value = 0;
            if (yearData[regionId]) {
                value = activeFilters.fundingSource.isActive 
                    ? (yearData[regionId].bySource[activeFilters.fundingSource.value] || 0)
                    : yearData[regionId].total;
            }
            return { label: regionCodes[regionId], value: Math.round(value) };
        });
    }
    return [];
}

// --- Incoming Filter Display ---
function updateAllIncomingFilters() {
    updateIncomingFiltersForChart('bar');
    updateIncomingFiltersForChart('pie');
    updateIncomingFiltersForChart('map');
}

function updateIncomingFiltersForChart(chartType) {
    const container = d3.select(`#incoming-filters-${chartType}`);
    let filtersHtml = [];
    
    if (chartType !== 'bar') { // Bar chart shows all years, doesn't take year as filter
        if (activeFilters.year.isActive && activeFilters.year.source !== chartType) {
            filtersHtml.push(`<b>Год:</b> ${activeFilters.year.value}`);
        }
    }

    if (chartType !== 'map') { // Map shows all regions, doesn't take region as filter
         if (activeFilters.region.isActive && activeFilters.region.source !== chartType) {
            filtersHtml.push(`<b>Регион:</b> ${regionCodes[activeFilters.region.value]}`);
        }
    }
   
    if (chartType !== 'pie') { // Pie shows all sources, doesn't take source as filter
        if (activeFilters.fundingSource.isActive && activeFilters.fundingSource.source !== chartType) {
            filtersHtml.push(`<b>Источник:</b> ${activeFilters.fundingSource.value}`);
        }
    }

    // Default year display for map and pie
    if ((chartType === 'map' || chartType === 'pie') && !filtersHtml.some(f => f.startsWith("<b>Год:"))) {
         filtersHtml.unshift(`<b>Год:</b> ${currentYear} (по умолч.)`);
    }

    container.html(filtersHtml.length > 0 ? "Входящие фильтры:<br>" + filtersHtml.join("<br>") : "");
}

// --- Start Application ---
init();
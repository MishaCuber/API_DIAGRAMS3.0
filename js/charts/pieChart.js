import { formatForDisplay } from '../utils.js';

export function drawPieChart() {
    const container = d3.select("#pie-chart-container");
    container.html("");

    const parentNode = container.node();
    if (!parentNode) return;

    const width = parentNode.clientWidth;
    const height = parentNode.clientHeight;
    const radius = Math.min(width, height) / 2 * 0.8;

    if (width <= 0 || height <= 0) return;

    const svg = container.append("svg")
        .attr("width", "100%")
        .attr("height", "100%")
        .attr("viewBox", `0 0 ${width} ${height}`)
        .append("g")
        .attr("transform", `translate(${width / 2}, ${height / 2})`);

    const pieData = getPieChartData();
    if (pieData.length === 0 || d3.sum(pieData, d => d.value) === 0) {
        svg.append("text").attr("text-anchor", "middle").text("Нет данных");
        return;
    }

    const color = d3.scaleOrdinal(window.dashboard.fundingSourceColors)
        .domain(window.dashboard.fundingSources);

    const pie = d3.pie().value(d => d.value).sort(null).padAngle(0.01);
    const arc = d3.arc().innerRadius(0).outerRadius(radius);
    const hoverArc = d3.arc().innerRadius(0).outerRadius(radius * 1.05);
    const highlightArc = d3.arc().innerRadius(0).outerRadius(radius * 1.02);

    svg.selectAll(".arc").data(pie(pieData)).join("g").attr("class", "arc")
        .append("path")
        .attr("class", "pie-slice-stroke")
        .attr("d", arc)
        .attr("fill", d => color(d.data.source))
        .on("mouseover", function(event, d) {
            if (!isActiveFilter(d.data.source)) {
                d3.select(this).transition().duration(100).attr("d", hoverArc);
            }
            showPieTooltip(event, d, pieData);
        })
        .on("mouseout", function(event, d) {
            const pathArc = isActiveFilter(d.data.source) ? highlightArc : arc;
            d3.select(this).transition().duration(100).attr("d", pathArc);
            hideTooltip();
        })
        .on("click", (event, d) => handlePieClick(d.data));

    const { activeFilters } = window.dashboard;
    if (activeFilters.fundingSource.isActive && activeFilters.fundingSource.source === 'pieChart') {
        svg.selectAll("path")
            .filter(d => d.data.source === activeFilters.fundingSource.value)
            .classed("highlighted-arc", true)
            .attr("d", highlightArc);
    }
    
    drawPieLegend(pieData, color);
}

function getPieChartData() {
    const { rawData, activeFilters, currentYear, fundingSources } = window.dashboard;
    if (!rawData.commissionedArea) return [];

    const yearToUse = activeFilters.year.isActive ? activeFilters.year.value : currentYear;
    const yearData = rawData.commissionedArea[yearToUse];
    if (!yearData) return [];

    const regionsToSum = activeFilters.region.isActive ? [activeFilters.region.value] : Object.keys(yearData);
    
    const dataBySource = {};
    fundingSources.forEach(source => {
        dataBySource[source] = 0;
        regionsToSum.forEach(r => {
            if (yearData[r]) {
                dataBySource[source] += yearData[r].bySource[source] || 0;
            }
        });
    });

    return Object.entries(dataBySource).map(([source, value]) => ({ source, value }))
        .filter(d => d.value > 0);
}

function drawPieLegend(pieData, colorScale) {
    const legendContainer = d3.select("#pie-legend");
    legendContainer.html("");
    const sourceNames = pieData.map(d => d.source);

    sourceNames.forEach(source => {
        const legendItem = legendContainer.append("div").attr("class", "legend-item");
        legendItem.append("div")
            .attr("class", "legend-color-box")
            .style("background-color", colorScale(source));
        legendItem.append("span").text(source);
    });
}

function isActiveFilter(source) {
    const { activeFilters } = window.dashboard;
    return activeFilters.fundingSource.isActive && 
           activeFilters.fundingSource.source === 'pieChart' && 
           activeFilters.fundingSource.value === source;
}

function showPieTooltip(event, d, allData) {
    const { tooltip } = window.dashboard;
    const total = d3.sum(allData, item => item.value);
    const percentage = total > 0 ? (d.data.value / total * 100).toFixed(1).replace('.', ',') : 0;
    
    tooltip.transition().duration(200).style("opacity", .9);
    tooltip.html(`<b>${d.data.source}</b><br>${formatForDisplay(d.data.value)} м² (${percentage}%)`)
        .style("left", (event.pageX + 10) + "px")
        .style("top", (event.pageY - 28) + "px");
}

function hideTooltip() {
    window.dashboard.tooltip.transition().duration(500).style("opacity", 0);
}

function handlePieClick(d) {
    const { isPulsating, stopPulsation, updateFiltersAndSaveHistory } = window.dashboard;
    if (isPulsating) stopPulsation();

    const sourceName = d.source;
    updateFiltersAndSaveHistory(filters => {
        if (filters.fundingSource.value === sourceName && filters.fundingSource.source === 'pieChart') {
            filters.fundingSource = { value: null, source: null, isActive: false };
        } else {
            filters.fundingSource = { value: sourceName, source: 'pieChart', isActive: true };
        }
    });
}
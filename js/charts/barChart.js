import { formatForDisplay, getNiceDomain, getScaledNumber, customFormat } from '../utils.js';

export function drawBarChart() {
    const container = d3.select("#bar-chart-container");
    container.html("");

    const parentNode = container.node();
    if (!parentNode) return;
    
    const margin = { top: 20, right: 20, bottom: 40, left: 80 };
    const width = parentNode.clientWidth - margin.left - margin.right;
    const height = parentNode.clientHeight - margin.top - margin.bottom;

    if (width <= 0 || height <= 0) return;

    const svg = container.append("svg")
        .attr("width", "100%")
        .attr("height", "100%")
        .attr("viewBox", `0 0 ${parentNode.clientWidth} ${parentNode.clientHeight}`)
        .append("g")
        .attr("transform", `translate(${margin.left},${margin.top})`);

    const chartData = getBarChartData();
    if (chartData.length === 0) {
        svg.append("text").attr("x", width / 2).attr("y", height / 2).attr("text-anchor", "middle").text("Нет данных");
        return;
    }

    const x = d3.scaleBand()
        .domain(chartData.map(d => d.year))
        .range([0, width])
        .padding(0.2);

    const yDomain = getNiceDomain(chartData.map(d => d.value));
    const y = d3.scaleLinear().domain(yDomain).range([height, 0]);
    
    const scaleInfo = getScaledNumber(yDomain[1]);
    const unit = scaleInfo.suffix ? `${scaleInfo.suffix} м.кв.` : 'м.кв.';
    
    svg.append("g").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x).tickFormat(d3.format("d")));
    svg.append("g").call(d3.axisLeft(y).ticks(5).tickFormat(d => customFormat(".2~s")(d / scaleInfo.divisor)));
    
    svg.append("text").attr("transform", "rotate(-90)").attr("y", 0 - margin.left + 15).attr("x", 0 - (height / 2))
        .attr("class", "axis-label").style("text-anchor", "middle").text(unit);

    svg.selectAll(".bar").data(chartData).join("rect")
        .attr("class", "bar default-bar-fill")
        .attr("x", d => x(d.year))
        .attr("width", x.bandwidth())
        .attr("y", d => y(Math.max(0, d.value)))
        .attr("height", d => height - y(Math.max(0, d.value)))
        .on("mouseover", showTooltip)
        .on("mouseout", hideTooltip)
        .on("click", (event, d) => handleBarClick(d));

    const { activeFilters } = window.dashboard;
    if (activeFilters.year.isActive && activeFilters.year.source === 'barChart') {
        svg.selectAll(".bar").filter(d => d.year === activeFilters.year.value).classed("highlighted-bar", true);
    }
}

function getBarChartData() {
    const { rawData, activeFilters, years } = window.dashboard;
    if (!rawData.commissionedArea || Object.keys(rawData.commissionedArea).length === 0) return [];

    return years.map(year => {
        const yearData = rawData.commissionedArea[year];
        let value = 0;
        if (yearData) {
            const regionsToSum = (activeFilters.region.isActive && activeFilters.region.source !== 'barChart') 
                ? [activeFilters.region.value] 
                : Object.keys(yearData);
            
            const sourceFilter = activeFilters.fundingSource;
            if (sourceFilter.isActive && sourceFilter.source !== 'barChart') {
                regionsToSum.forEach(r => { value += yearData[r]?.bySource[sourceFilter.value] || 0; });
            } else {
                regionsToSum.forEach(r => { value += yearData[r]?.total || 0; });
            }
        }
        return { year, value };
    }).sort((a, b) => a.year - b.year);
}

function showTooltip(event, d) {
    const { tooltip } = window.dashboard;
    tooltip.transition().duration(200).style("opacity", .9);
    tooltip.html(`<b>${d.year}</b><br>${formatForDisplay(d.value)} м²`)
        .style("left", (event.pageX + 10) + "px")
        .style("top", (event.pageY - 28) + "px");
}

function hideTooltip() {
    window.dashboard.tooltip.transition().duration(500).style("opacity", 0);
}

function handleBarClick(d) {
    const { isPulsating, stopPulsation, updateFiltersAndSaveHistory } = window.dashboard;
    if (isPulsating) stopPulsation();

    updateFiltersAndSaveHistory(filters => {
        if (filters.year.value === d.year && filters.year.source === 'barChart') {
            filters.year = { value: null, source: null, isActive: false };
        } else {
            filters.year = { value: d.year, source: 'barChart', isActive: true };
        }
    });
}
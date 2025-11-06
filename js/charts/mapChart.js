import { formatForDisplay, getNiceDomain, generateNiceTicks, getScaledNumber } from '../utils.js';

export function drawMapChart() {
    const { belarusGeoData } = window.dashboard;
    if (!belarusGeoData) {
        console.error("GeoData for map is not loaded.");
        return;
    }

    const container = d3.select("#map-chart-container");
    container.html("");

    const parentNode = container.node();
    if (!parentNode) return;

    const margin = { top: 10, right: 10, bottom: 10, left: 10 };
    const width = parentNode.clientWidth - margin.left - margin.right;
    const height = parentNode.clientHeight - margin.top - margin.bottom;

    if (width <= 0 || height <= 0) return;

    const svg = container.append("svg")
        .attr("width", "100%")
        .attr("height", "100%")
        .attr("viewBox", `0 0 ${parentNode.clientWidth} ${parentNode.clientHeight}`)
        .append("g")
        .attr("transform", `translate(${margin.left},${margin.top})`);

    const { dataForMap, values } = getMapData();
    if (values.length === 0) {
        svg.append("text").attr("x", width / 2).attr("y", height / 2).attr("text-anchor", "middle").text("Нет данных");
        return;
    }
    
    const colorDomain = getNiceDomain(values);
    const colorScale = d3.scaleSequential(colorDomain, d3.interpolateBlues);
    
    const projection = d3.geoMercator().fitSize([width, height], belarusGeoData);
    const pathGenerator = d3.geoPath().projection(projection);

    svg.selectAll(".region-path")
        .data(belarusGeoData.features)
        .join("path")
        .attr("class", "region-path")
        .attr("d", pathGenerator)
        .attr("fill", d => {
            const value = dataForMap[d.properties.id];
            return value != null ? colorScale(value) : "#ccc";
        })
        .on("mouseover", function (event, d) {
            if (!isActiveFilter(d.properties.id)) {
                d3.select(this).raise().style("stroke", "#374151").style("stroke-width", "2px");
            }
            showTooltip(event, d, dataForMap);
        })
        .on("mouseout", function (event, d) {
            if (!isActiveFilter(d.properties.id)) {
                d3.select(this).style("stroke", null).style("stroke-width", null);
            }
            hideTooltip();
        })
        .on("click", (event, d) => handleMapClick(d));

    const { activeFilters } = window.dashboard;
    if (activeFilters.region.isActive && activeFilters.region.source === 'mapChart') {
        svg.selectAll(".region-path")
            .filter(d => d.properties.id === activeFilters.region.value)
            .classed("highlighted-region", true)
            .raise();
    }
    
    drawMapLegend(colorScale);
}

function getMapData() {
    const { rawData, activeFilters, currentYear, regionCodes } = window.dashboard;
    const dataForMap = {};
    const values = [];

    if (!rawData.commissionedArea) return { dataForMap, values };
    
    const yearToUse = activeFilters.year.isActive ? activeFilters.year.value : currentYear;
    const yearData = rawData.commissionedArea[yearToUse];
    if (!yearData) return { dataForMap, values };

    Object.keys(regionCodes).forEach(regionId => {
        const regionData = yearData[regionId];
        if (regionData) {
            let value = 0;
            if (activeFilters.fundingSource.isActive) {
                value = regionData.bySource[activeFilters.fundingSource.value] || 0;
            } else {
                value = regionData.total || 0;
            }
            dataForMap[regionId] = value;
            values.push(value);
        } else {
            dataForMap[regionId] = 0;
        }
    });

    return { dataForMap, values };
}

function drawMapLegend(colorScale) {
    const legendContainer = d3.select("#map-legend");
    legendContainer.html("");

    const [minVal, maxVal] = colorScale.domain();
    if (minVal == null || maxVal == null || minVal === maxVal) return;
    
    const scaleInfo = getScaledNumber(maxVal);
    const unitLabel = scaleInfo.suffix ? `(${scaleInfo.suffix} м.кв.)` : '(м.кв.)';
    const divisor = scaleInfo.divisor;

    const parentWidth = legendContainer.node().getBoundingClientRect().width;
    const legendWidth = Math.min(parentWidth * 0.8, 250);
    const legendHeight = 10;
    
    const legendSvg = legendContainer.append("svg").attr("width", legendWidth).attr("height", 50);
    
    legendSvg.append("text").attr("x", legendWidth / 2).attr("y", 12).attr("text-anchor", "middle")
        .style("font-size", "0.8rem").style("font-weight", "600").text(unitLabel);
    
    const defs = legendSvg.append("defs");
    const linearGradient = defs.append("linearGradient").attr("id", "map-gradient");
    linearGradient.selectAll("stop")
        .data(d3.range(11).map(i => i / 10))
        .enter().append("stop")
        .attr("offset", d => `${d * 100}%`)
        .attr("stop-color", d => d3.interpolateBlues(d));
    
    const legendContentGroup = legendSvg.append("g").attr("transform", "translate(0, 20)");
    legendContentGroup.append("rect").attr("width", legendWidth).attr("height", legendHeight).style("fill", "url(#map-gradient)");

    const legendScale = d3.scaleLinear().domain([minVal, maxVal]).range([0, legendWidth]);
    const tickValues = generateNiceTicks(minVal, maxVal, Math.max(3, Math.floor(legendWidth / 60)));
    
    const ticks = legendContentGroup.selectAll(".tick").data(tickValues).join("g")
        .attr("class", "tick").attr("transform", d => `translate(${legendScale(d)}, 0)`);
    
    ticks.append("line").attr("y1", legendHeight).attr("y2", legendHeight + 4).attr("stroke", "var(--db-text-main)");
    ticks.append("text").attr("y", legendHeight + 16)
        .attr("text-anchor", d => d === minVal ? "start" : d === maxVal ? "end" : "middle")
        .text(d => d3.formatLocale({"decimal": ",", "thousands": " "}).format(".2~s")(d / divisor));
}

function isActiveFilter(regionId) {
    const { activeFilters } = window.dashboard;
    return activeFilters.region.isActive && 
           activeFilters.region.source === 'mapChart' && 
           activeFilters.region.value === regionId;
}

function showTooltip(event, d, data) {
    const { tooltip, regionCodes } = window.dashboard;
    const regionId = d.properties.id;
    const value = data[regionId] || 0;
    tooltip.transition().duration(200).style("opacity", .9);
    tooltip.html(`<b>${regionCodes[regionId]}</b><br>${formatForDisplay(value)} м²`)
        .style("left", (event.pageX + 10) + "px")
        .style("top", (event.pageY - 28) + "px");
}

function hideTooltip() {
    window.dashboard.tooltip.transition().duration(500).style("opacity", 0);
}

function handleMapClick(d) {
    const { isPulsating, stopPulsation, updateFiltersAndSaveHistory } = window.dashboard;
    if (isPulsating) stopPulsation();

    const regionId = d.properties.id;
    updateFiltersAndSaveHistory(filters => {
        if (filters.region.value === regionId && filters.region.source === 'mapChart') {
            filters.region = { value: null, source: null, isActive: false };
        } else {
            filters.region = { value: regionId, source: 'mapChart', isActive: true };
        }
    });
}
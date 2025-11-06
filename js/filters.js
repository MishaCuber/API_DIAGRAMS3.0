let activeFilters = null;
let updateChartsCallback = null;
let isAddingFilter = false;
let previousFilterState = null;
let filterRenderOrder = [];

const ALL_FILTER_TYPES = ['year', 'region', 'fundingSource'];
const FILTER_TYPE_NAMES = {
    year: 'Год',
    region: 'Регион',
    fundingSource: 'Источник финансирования'
};
const FILTER_SOURCE_MAP = {
    year: 'barChart',
    region: 'mapChart',
    fundingSource: 'pieChart'
};


/**
 * Initializes the filter module.
 * @param {function} onUpdate - Callback function to execute when filters change.
 */
export function initFilters(onUpdate) {
    activeFilters = window.dashboard.activeFilters;
    updateChartsCallback = onUpdate;
    setupFilterEventHandlers();
    updateFilterDisplay();
}

/**
 * Central function to update filters, save history for undo, and trigger a re-render.
 * @param {function} mutator - A function that receives the current filters object and modifies it.
 */
export function updateFiltersAndSaveHistory(mutator) {
    const oldFilters = JSON.parse(JSON.stringify(activeFilters));
    previousFilterState = {
        filters: oldFilters,
        order: [...filterRenderOrder]
    };

    mutator(activeFilters);

    updateFilterRenderOrder(oldFilters);
    applyFilters();
}

/**
 * Applies the current filter state to the UI and triggers chart updates.
 */
export function applyFilters() {
    updateFilterDisplay();
    if (updateChartsCallback) {
        updateChartsCallback();
    }
}


function setupFilterEventHandlers() {
    d3.select("#add-filter-btn").on("click", () => {
        if (isAddingFilter) return;
        isAddingFilter = true;
        updateFilterDisplay();
    });

    d3.select("#clear-filters-btn").on("mouseover", () => {
        d3.selectAll('#active-filters-tbody tr .custom-select-wrapper:not(.is-inactive)').classed('highlight-value-blue', true);
    }).on("mouseout", () => {
        d3.selectAll('.highlight-value-blue').classed('highlight-value-blue', false);
    }).on("click", () => {
        updateFiltersAndSaveHistory(filters => {
            ALL_FILTER_TYPES.forEach(type => {
                if (filters[type].value !== null) filters[type].isActive = false;
            });
        });
    });

    d3.select("#delete-filters-btn").on("mouseover", () => {
        d3.selectAll('#active-filters-tbody tr:not(.filter-add-row)').classed('highlight-row-red', true);
    }).on("mouseout", () => {
        d3.selectAll('.highlight-row-red').classed('highlight-row-red', false);
    }).on("click", () => {
        updateFiltersAndSaveHistory(filters => {
            ALL_FILTER_TYPES.forEach(type => {
                filters[type] = { value: null, source: null, isActive: false };
            });
            filterRenderOrder = [];
            isAddingFilter = false;
        });
    });

    d3.select("#undo-btn").on("click", () => {
        if (previousFilterState) {
            Object.assign(activeFilters, previousFilterState.filters);
            filterRenderOrder = [...previousFilterState.order];
            previousFilterState = null;
            applyFilters();
        }
    });

    d3.select("#toggle-filters-btn").on("click", function() {
        const filterDisplay = d3.select("#active-filters-display");
        const isCollapsed = filterDisplay.classed("is-collapsed");
        filterDisplay.classed("is-collapsed", !isCollapsed);
        
        d3.select(this).attr("title", !isCollapsed ? "развернуть" : "свернуть");
        const count = filterRenderOrder.length;
        d3.select("#active-filters-count").style("display", !isCollapsed ? "inline" : "none").text(`(активных: ${count})`);
    });
    
    // Global click listener to close selects and cancel adding a filter
    window.addEventListener('click', (event) => {
        if (!event.target.closest('.custom-select-wrapper')) {
            d3.selectAll('.custom-select-wrapper.open').classed('open', false);
        }
        if (isAddingFilter && !event.target.closest('#active-filters-display')) {
            isAddingFilter = false;
            updateFilterDisplay();
        }
    });
}


/**
 * Renders the entire filter panel UI based on the current state.
 */
export function updateFilterDisplay() {
    const tbody = d3.select("#active-filters-tbody");
    tbody.html("");

    filterRenderOrder.forEach(type => {
        const filter = activeFilters[type];
        if (filter.value !== null) {
            renderFilterRow(tbody, type, filter);
        }
    });

    if (isAddingFilter) {
        createTemporaryAddRow(tbody);
    }

    updateControlButtonsState();
}

function renderFilterRow(tbody, type, filter) {
    const row = tbody.append("tr");
    row.append("td").attr('class', 'col-source').text(FILTER_TYPE_NAMES[type]);
    
    const valueCell = row.append("td").attr('class', 'col-value');
    createCustomSelect(type, filter.value, filter.isActive, valueCell);
    
    row.append("td").attr('class', 'col-delete')
        .append("span")
        .attr("class", "btn-delete-icon")
        .attr("title", "Удалить фильтр")
        .html("×")
        .on("click", () => {
            updateFiltersAndSaveHistory(filters => {
                filters[type] = { value: null, source: null, isActive: false };
                isAddingFilter = false;
            });
        });
}


function createCustomSelect(filterType, currentValue, isActive, parentElement) {
    const INACTIVE_VALUE = '--INACTIVE--';
    const { years, regionCodes, fundingSources } = window.dashboard;

    let options = [];
    let currentText = "Не выбрано";

    if (filterType === 'year') {
        options = years.map(y => ({ value: y, text: y.toString() }));
        if (isActive) currentText = currentValue;
    } else if (filterType === 'region') {
        options = Object.entries(regionCodes).map(([key, value]) => ({ value: key, text: value }));
        if (isActive) currentText = regionCodes[currentValue] || currentValue;
    } else if (filterType === 'fundingSource') {
        options = fundingSources.map(s => ({ value: s, text: s }));
        if (isActive) currentText = currentValue;
    }

    const wrapper = parentElement.append('div').attr('class', 'custom-select-wrapper').classed('is-inactive', !isActive);
    const trigger = wrapper.append('div').attr('class', 'custom-select-trigger');
    trigger.append('span').attr('class', 'custom-select-value').text(currentText);
    trigger.append('span').attr('class', 'custom-select-icon');
    const optionsList = wrapper.append('div').attr('class', 'custom-select-options');
    
    optionsList.append('div').attr('class', 'custom-select-option').attr('data-value', INACTIVE_VALUE).text('Не выбрано');
    options.forEach(opt => {
        optionsList.append('div').attr('class', 'custom-select-option').attr('data-value', opt.value).text(opt.text);
    });

    optionsList.selectAll('.custom-select-option').on('click', function(event) {
        event.stopPropagation();
        const selectedValue = d3.select(this).attr('data-value');
        wrapper.classed('open', false);
        
        updateFiltersAndSaveHistory(filters => {
            const filter = filters[filterType];
            if (selectedValue === INACTIVE_VALUE) {
                filter.isActive = false;
            } else {
                filter.value = filterType === 'year' ? parseInt(selectedValue, 10) : selectedValue;
                filter.isActive = true;
                if (!filter.source) { // Assign a source if it's a new filter
                    filter.source = FILTER_SOURCE_MAP[filterType];
                }
            }
        });
    });

    trigger.on('click', function(event) {
        event.stopPropagation();
        const isOpen = wrapper.classed('open');
        d3.selectAll('.custom-select-wrapper.open').classed('open', false);
        wrapper.classed('open', !isOpen);
    });
}

function createTemporaryAddRow(tbody) {
    const availableTypes = ALL_FILTER_TYPES.filter(type => activeFilters[type].value === null);
    if (availableTypes.length === 0) {
        isAddingFilter = false;
        return;
    }
    const row = tbody.append('tr').attr('class', 'filter-add-row');

    const sourceCell = row.append('td').attr('class', 'col-source');
    const wrapper = sourceCell.append('div').attr('class', 'custom-select-wrapper open');
    wrapper.append('div').attr('class', 'custom-select-trigger')
        .html(`<span class="custom-select-value">Выберите тип...</span><span class="custom-select-icon"></span>`);
    const optionsList = wrapper.append('div').attr('class', 'custom-select-options');

    availableTypes.forEach(type => {
        optionsList.append('div').attr('class', 'custom-select-option').attr('data-type', type)
            .text(FILTER_TYPE_NAMES[type])
            .on('click', function(event) {
                event.stopPropagation();
                const selectedType = d3.select(this).attr('data-type');
                
                updateFiltersAndSaveHistory(filters => {
                    let defaultValue;
                    if (selectedType === 'year') defaultValue = window.dashboard.years[0];
                    if (selectedType === 'region') defaultValue = Object.keys(window.dashboard.regionCodes)[0];
                    if (selectedType === 'fundingSource') defaultValue = window.dashboard.fundingSources[0];
                    
                    filters[selectedType] = { value: defaultValue, source: FILTER_SOURCE_MAP[selectedType], isActive: true };
                    isAddingFilter = false;
                });
            });
    });

    row.append('td').attr('class', 'col-value cell-placeholder').text('---');
    row.append('td').attr('class', 'col-delete cell-placeholder').html('<span class="btn-delete-icon">×</span>');
}


function updateFilterRenderOrder(oldFilters) {
    ALL_FILTER_TYPES.forEach(type => {
        const wasPresent = oldFilters[type].value !== null;
        const isPresent = activeFilters[type].value !== null;
        const indexInOrder = filterRenderOrder.indexOf(type);

        if (isPresent && !wasPresent && indexInOrder === -1) filterRenderOrder.push(type);
        else if (!isPresent && wasPresent && indexInOrder > -1) filterRenderOrder.splice(indexInOrder, 1);
    });
}

function updateControlButtonsState() {
    const existingFilterCount = filterRenderOrder.length;
    const activeFilterCount = ALL_FILTER_TYPES.filter(type => activeFilters[type].isActive).length;

    d3.select("#undo-btn").style('display', previousFilterState ? 'flex' : 'none');
    
    const addBtn = d3.select("#add-filter-btn");
    const allFiltersUsed = existingFilterCount === ALL_FILTER_TYPES.length;
    addBtn.property('disabled', allFiltersUsed).classed('is-disabled', allFiltersUsed);
    addBtn.attr('title', allFiltersUsed ? 'Все фильтры уже добавлены' : 'Добавить новый фильтр');
    
    d3.select("#clear-filters-btn").style('display', activeFilterCount > 0 ? 'flex' : 'none');
    d3.select("#delete-filters-btn").style('display', existingFilterCount > 0 ? 'flex' : 'none');
    
    const toggleBtn = d3.select("#toggle-filters-btn");
    const isCollapsed = d3.select("#active-filters-display").classed("is-collapsed");

    toggleBtn.style("display", existingFilterCount > 0 ? "flex" : "none");
    if (existingFilterCount === 0) {
        d3.select("#active-filters-display").classed("is-collapsed", false);
    }
    
    d3.select("#active-filters-count")
      .style("display", isCollapsed && existingFilterCount > 0 ? "inline" : "none")
      .text(`(активных: ${existingFilterCount})`);
}
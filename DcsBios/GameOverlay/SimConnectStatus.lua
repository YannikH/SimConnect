-- SimConnect panel status: a small window in DCS showing the state of SimConnect's DCS-BIOS panels
-- (OK, slow, not responding, ...), so a dead panel is noticed without leaving the cockpit.
--
-- Installed by SimConnect (DCS-BIOS page > Devices > In-game status window). SimConnect sends the
-- status as text over UDP to 127.0.0.1:{{PORT}}; this script only shows it. Lines starting with
-- [SimConnectStatus] in Saved Games\DCS\Logs\dcs.log tell whether it loaded.
--
-- Version {{VERSION}}. Installing again from SimConnect replaces this file; edits here are lost then.

local function loadSimConnectStatus()
    package.path = package.path .. ";.\\Scripts\\?.lua;.\\Scripts\\UI\\?.lua;.\\LuaSocket\\?.lua;"
    package.cpath = package.cpath .. ";.\\LuaSocket\\?.dll;"

    local lfs = require("lfs")
    local socket = require("socket")
    local DialogLoader = require("DialogLoader")
    local dxgui = require("dxgui")

    local PORT = {{PORT}}
    -- SimConnect sends once a second; this long without a message means it stopped.
    local STALE_SECONDS = 5
    local WIDTH, MARGIN, HEADER, LINE = 380, 12, 30, 22

    local function log(message)
        net.log("[SimConnectStatus] " .. message)
    end

    local udp = socket.udp()
    local ok, err = udp:setsockname("127.0.0.1", PORT)
    if not ok then
        log("cannot listen on UDP port " .. PORT .. ": " .. tostring(err))
        return
    end
    udp:settimeout(0)

    local window = DialogLoader.spawnDialogFromFile(lfs.writedir() .. "Scripts\\SimConnect\\SimConnectStatus.dlg", {})
    local text = window.Box.Text
    window:setVisible(false)

    local state = {
        lines = {},        -- { level = "ok" | "warn" | "error" | "off", text = "..." }
        onlyProblems = false,
        title = "SimConnect panels",
        heard = nil,       -- real time of the last message, nil until the first one
        shown = nil,       -- what the window shows now, to update only on change
    }

    local function now()
        if DCS and DCS.getRealTime then return DCS.getRealTime() end
        return os.clock()
    end

    -- "SIMCONNECT 1" / "only problems|all" / "title <text>" / "line <level>\t<text>" ...
    local function parse(message)
        local lines, onlyProblems, title = {}, false, "SimConnect panels"
        local first = true
        for row in string.gmatch(message, "[^\n]+") do
            if first then
                if row ~= "SIMCONNECT 1" then return nil end
                first = false
            elseif row == "only problems" then
                onlyProblems = true
            elseif string.sub(row, 1, 6) == "title " then
                title = string.sub(row, 7)
            elseif string.sub(row, 1, 5) == "line " then
                local level, body = string.match(string.sub(row, 6), "^(%a+)\t(.*)$")
                if level then table.insert(lines, { level = level, text = body }) end
            end
        end
        if first then return nil end
        return lines, onlyProblems, title
    end

    local function receive()
        while true do
            local message = udp:receive()
            if not message then return end
            local lines, onlyProblems, title = parse(message)
            if lines then
                state.lines, state.onlyProblems, state.title = lines, onlyProblems, title
                state.heard = now()
            end
        end
    end

    local function hasProblem(lines)
        for _, line in ipairs(lines) do
            if line.level == "warn" or line.level == "error" then return true end
        end
        return false
    end

    -- Shows rows (or hides the window when rows is nil), resizing it to fit, top right.
    local function show(title, rows)
        local key = rows and (title .. "\n" .. table.concat(rows, "\n")) or ""
        if key == state.shown then return end
        state.shown = key
        if not rows then
            window:setVisible(false)
            return
        end
        local screenWidth = dxgui.GetScreenSize()
        local height = HEADER + LINE * #rows + 10
        window:setText(title)
        window:setBounds(screenWidth - WIDTH - MARGIN, MARGIN + 40, WIDTH, height)
        window.Box:setBounds(0, 0, WIDTH, height - HEADER)
        text:setBounds(4, 2, WIDTH - 8, height - HEADER - 4)
        text:setText(table.concat(rows, "\n"))
        window:setVisible(true)
    end

    local marks = { ok = "OK", warn = "!!", error = "XX", off = "--" }

    local function update()
        if state.heard == nil then
            show(nil, nil)
            return
        end
        local silent = now() - state.heard
        if silent > STALE_SECONDS then
            show("SimConnect: no status", { string.format("No status from SimConnect for %d s.", math.floor(silent)), "Is it still running?" })
            return
        end
        if state.onlyProblems and not hasProblem(state.lines) then
            show(nil, nil)
            return
        end
        local rows = {}
        for _, line in ipairs(state.lines) do
            table.insert(rows, (marks[line.level] or "  ") .. "   " .. line.text)
        end
        if #rows == 0 then rows = { "No DCS-BIOS panels set up in SimConnect." } end
        show(state.title, rows)
    end

    local nextUpdate = 0
    DCS.setUserCallbacks({
        onSimulationFrame = function()
            local okFrame, frameErr = pcall(function()
                receive()
                local t = now()
                if t >= nextUpdate then
                    nextUpdate = t + 0.25
                    update()
                end
            end)
            if not okFrame then log("update failed: " .. tostring(frameErr)) end
        end,
        onSimulationStop = function()
            pcall(show, nil, nil)
            state.heard = nil
        end,
    })

    log("loaded, listening on 127.0.0.1:" .. PORT)
end

local status, err = pcall(loadSimConnectStatus)
if not status then
    net.log("[SimConnectStatus] could not load: " .. tostring(err))
end

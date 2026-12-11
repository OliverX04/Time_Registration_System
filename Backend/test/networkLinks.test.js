import assert from "node:assert/strict"
import test from "node:test"
import { getNetworkLinks, networkCandidates } from "../src/services/networkLinks.js"

const interfaces = {
    "Wi-Fi 2": [{ address: "10.1.2.3" }, { address: "fe80::1" }],
    Ethernet: [{ address: "192.168.1.5" }, { address: "169.254.5.2" }, { address: "203.0.113.8" }],
    "vEthernet (WSL)": [{ address: "172.30.32.1" }],
    Campus: [{ address: "172.16.1.2" }]
}

test("sharing lists connected physical adapters, including renamed ones, on the actual port", () => {
    const connected = new Set(["Wi-Fi 2", "Campus"])
    assert.deepEqual(networkCandidates("0.0.0.0", 4101, interfaces, connected), [
        { name: "Wi-Fi 2", url: "http://10.1.2.3:4101/login" },
        { name: "Campus", url: "http://172.16.1.2:4101/login" }
    ])
    assert.deepEqual(networkCandidates("0.0.0.0", 3100, interfaces, new Set()), [])
})

test("fallback skips virtual, public and link-local addresses and respects a single bound address", () => {
    const wifi = { name: "Wi-Fi 2", url: "http://10.1.2.3:3100/login" }
    assert.deepEqual(networkCandidates("0.0.0.0", 3100, interfaces, null), [
        wifi, { name: "Ethernet", url: "http://192.168.1.5:3100/login" }
    ])
    assert.deepEqual(networkCandidates("10.1.2.3", 3100, interfaces, null), [wifi])
})

test("local-only mode never offers a link for other devices", async () => {
    assert.deepEqual(await getNetworkLinks("127.0.0.1", 3100), [])
    assert.deepEqual(await getNetworkLinks("::1", 3100), [])
})

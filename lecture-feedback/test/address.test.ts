import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { NetworkInterfaceInfo } from 'node:os'
import { listAddresses, pickAddress } from '../local/address.ts'

const v4 = (address: string, internal = false) => ({ address, family: 'IPv4', internal }) as NetworkInterfaceInfo
const v6 = (address: string) => ({ address, family: 'IPv6', internal: false }) as NetworkInterfaceInfo

test('와이파이 주소를 먼저, VPN과 가상 장치는 뒤에 놓는다', () => {
  const all = listAddresses({
    lo0: [v4('127.0.0.1', true)],
    utun4: [v4('100.64.0.9')],
    bridge100: [v4('192.168.64.1')],
    'vEthernet (WSL)': [v4('172.20.0.1')],
    en9: [v4('169.254.3.3'), v6('fe80::1')],
    en7: [v4('203.0.113.5')],
    en0: [v4('192.0.2.1'), v4('192.168.0.10')],
  })
  assert.deepEqual(all.map((a) => [a.ip, a.kind]), [
    ['192.168.0.10', 'lan'], ['192.168.64.1', 'virtual'], ['172.20.0.1', 'virtual'], ['100.64.0.9', 'vpn'],
    ['203.0.113.5', 'public'], ['192.0.2.1', 'public'],
  ])
})

test('저절로 고르는 것은 와이파이·유선뿐이고, 쓰던 주소가 있으면 바꾸지 않는다', () => {
  const lan = { ip: '192.168.0.10', name: 'en0', kind: 'lan' } as const
  const vpn = { ip: '100.64.0.9', name: 'utun4', kind: 'vpn' } as const
  const open = { ip: '203.0.113.5', name: 'en7', kind: 'public' } as const
  assert.equal(pickAddress([lan, vpn], null), lan.ip)
  assert.equal(pickAddress([lan, vpn], vpn.ip), vpn.ip)
  assert.equal(pickAddress([lan, vpn], '192.168.0.99'), lan.ip)
  assert.equal(pickAddress([vpn, open], null), null)
  assert.equal(pickAddress([open], open.ip), null)
  assert.equal(pickAddress([], null), null)
})

test('윈도우의 장치 이름: 와이파이를 고르고 가상 장치는 뒤로 보낸다', () => {
  const all = listAddresses({
    'vEthernet (Default Switch)': [v4('172.28.0.1')],
    '로컬 영역 연결* 10': [v4('192.168.137.1')],
    'VirtualBox Host-Only Network': [v4('192.168.56.1')],
    'Wi-Fi': [v4('192.168.0.23')],
    'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
  })
  assert.equal(pickAddress(all, null), '192.168.0.23')
  assert.deepEqual(all.map((a) => a.kind), ['lan', 'virtual', 'virtual', 'virtual'])
})

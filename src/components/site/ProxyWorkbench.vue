<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowRight, Layers3, Link2, PackageOpen, ShieldCheck, Sparkles } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import LinkConverter from './LinkConverter.vue'
import ReleaseExplorer from './ReleaseExplorer.vue'

const activeTab = ref('link')

function syncFromHash(): void {
  if (window.location.hash === '#release-parser' || window.location.hash === '#release') {
    activeTab.value = 'release'
  }
}

onMounted(() => {
  syncFromHash()
  window.addEventListener('hashchange', syncFromHash)
})

onBeforeUnmount(() => {
  window.removeEventListener('hashchange', syncFromHash)
})
</script>

<template>
  <section id="workbench" class="section-shell scroll-mt-24">
    <div class="section-heading">
      <div>
        <div class="section-kicker"><Sparkles class="size-3.5" /> DOWNLOAD WORKBENCH</div>
        <h2 class="section-title">一条链接，三层收敛。</h2>
        <p class="section-copy">
          链接转换在本地即时完成；需要 Release 元数据时，才启用带缓存的只读 Worker API。
        </p>
      </div>
      <div class="hidden items-center gap-2 rounded-full border border-border bg-card/40 px-4 py-2 text-[10px] font-bold tracking-[0.12em] text-muted-foreground sm:flex">
        <ShieldCheck class="size-3.5 text-primary" />
        STRICT INPUT · SAFE OUTPUT
      </div>
    </div>

    <Card class="workbench-card overflow-hidden">
      <div class="grid lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div class="min-w-0 p-4 sm:p-6 lg:p-8">
          <div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <Tabs v-model="activeTab" class="w-full sm:w-auto">
              <TabsList class="grid w-full grid-cols-2 sm:w-auto">
                <TabsTrigger value="link">
                  <Link2 class="size-4" />
                  链接转换
                </TabsTrigger>
                <TabsTrigger value="release">
                  <PackageOpen class="size-4" />
                  Release 解析
                </TabsTrigger>
              </TabsList>
              <TabsContent value="link">
                <LinkConverter />
              </TabsContent>
              <TabsContent value="release">
                <div id="release-parser">
                  <ReleaseExplorer />
                </div>
              </TabsContent>
            </Tabs>
          </div>

          <div class="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-5">
            <p class="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground">VOID ROUTE / PUBLIC DOWNLOADS</p>
            <a href="#security" class="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline">
              查看安全边界
              <ArrowRight class="size-3" />
            </a>
          </div>
        </div>

        <aside class="border-t border-white/[0.07] bg-white/[0.02] p-5 lg:border-l lg:border-t-0 lg:p-6">
          <div class="flex items-center gap-2">
            <Layers3 class="size-4 text-primary" />
            <p class="text-[10px] font-bold tracking-[0.16em] text-muted-foreground">ROUTE POLICY</p>
          </div>

          <div class="mt-5 space-y-3">
            <div class="policy-row">
              <span>01</span>
              <div>
                <p>浏览器缓存</p>
                <small>命中后不进入 Worker</small>
              </div>
            </div>
            <div class="policy-row">
              <span>02</span>
              <div>
                <p>Edge Cache API</p>
                <small>避免重复访问 GitHub</small>
              </div>
            </div>
            <div class="policy-row">
              <span>03</span>
              <div>
                <p>GitHub Upstream</p>
                <small>单段或 6 路并发分片</small>
              </div>
            </div>
          </div>

          <div class="mt-6 rounded-2xl border border-white/[0.07] bg-black/20 p-4">
            <div class="flex items-center justify-between">
              <p class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground">INPUT SURFACE</p>
              <Badge variant="success">可审计</Badge>
            </div>
            <div class="mt-3 space-y-2 font-mono text-[10px] text-foreground/70">
              <p><span class="text-primary">GET</span> /gh/&lt;github-url&gt;</p>
              <p><span class="text-secondary-foreground">GET</span> /api/release</p>
              <p><span class="text-sky-300">GET</span> /api/health</p>
            </div>
          </div>

          <div class="mt-6 flex items-start gap-2 text-[10px] leading-5 text-muted-foreground">
            <ShieldCheck class="mt-0.5 size-3.5 shrink-0 text-primary" />
            不允许 POST、请求正文、Cookie、Authorization 透传与任意目标主机。
          </div>
        </aside>
      </div>
    </Card>
  </section>
</template>

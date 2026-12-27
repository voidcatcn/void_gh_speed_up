<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight, BookOpen, Layers3, Link2, PackageOpen, ShieldCheck, Sparkles } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { API_DOCS_URL } from '@/lib/site-links'
import LinkConverter from './LinkConverter.vue'
import ReleaseExplorer from './ReleaseExplorer.vue'

const activeTab = ref('link')
const linkRequest = ref<{ id: number; url: string } | null>(null)
const releaseRequest = ref<{ id: number; url: string } | null>(null)
let requestSequence = 0
const { t } = useI18n()

function openRelease(url: string): void {
  releaseRequest.value = { id: ++requestSequence, url }
  activeTab.value = 'release'
}

function openLink(url: string): void {
  linkRequest.value = { id: ++requestSequence, url }
  activeTab.value = 'link'
}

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
        <div class="section-kicker"><Sparkles class="size-3.5" /> {{ t('workbench.kicker') }}</div>
        <h2 class="section-title">{{ t('workbench.title') }}</h2>
        <p class="section-copy">
          {{ t('workbench.copy') }}
        </p>
      </div>
      <div class="hidden items-center gap-2 rounded-full border border-border bg-card/40 px-4 py-2 text-[10px] font-bold tracking-[0.12em] text-muted-foreground sm:flex">
        <ShieldCheck class="size-3.5 text-primary" />
        {{ t('workbench.strict') }}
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
                  {{ t('workbench.tabs.link') }}
                </TabsTrigger>
                <TabsTrigger value="release">
                  <PackageOpen class="size-4" />
                  {{ t('workbench.tabs.release') }}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="link">
                <LinkConverter
                  :request-id="linkRequest?.id"
                  :request-url="linkRequest?.url"
                  @open-release="openRelease"
                />
              </TabsContent>
              <TabsContent value="release">
                <div id="release-parser">
                  <ReleaseExplorer
                    :request-id="releaseRequest?.id"
                    :request-url="releaseRequest?.url"
                    @open-link="openLink"
                  />
                </div>
              </TabsContent>
            </Tabs>
          </div>

          <div class="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
            <p class="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground">{{ t('workbench.footer') }}</p>
            <div class="flex flex-wrap items-center gap-4">
              <a :href="API_DOCS_URL" class="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline">
                <BookOpen class="size-3" />
                {{ t('common.apiDocs') }}
              </a>
              <a href="#security" class="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground hover:text-primary hover:underline">
                {{ t('workbench.security') }}
                <ArrowRight class="size-3" />
              </a>
            </div>
          </div>
        </div>

        <aside class="border-t border-white/[0.07] bg-white/[0.02] p-5 lg:border-l lg:border-t-0 lg:p-6">
          <div class="flex items-center gap-2">
            <Layers3 class="size-4 text-primary" />
            <p class="text-[10px] font-bold tracking-[0.16em] text-muted-foreground">{{ t('workbench.policyTitle') }}</p>
          </div>

          <div class="mt-5 space-y-3">
            <div class="policy-row">
              <span>01</span>
              <div>
                <p>{{ t('workbench.policy.browser.title') }}</p>
                <small>{{ t('workbench.policy.browser.copy') }}</small>
              </div>
            </div>
            <div class="policy-row">
              <span>02</span>
              <div>
                <p>{{ t('workbench.policy.edge.title') }}</p>
                <small>{{ t('workbench.policy.edge.copy') }}</small>
              </div>
            </div>
            <div class="policy-row">
              <span>03</span>
              <div>
                <p>{{ t('workbench.policy.upstream.title') }}</p>
                <small>{{ t('workbench.policy.upstream.copy') }}</small>
              </div>
            </div>
          </div>

          <div class="mt-6 rounded-2xl border border-white/[0.07] bg-black/20 p-4">
            <div class="flex items-center justify-between">
              <p class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground">{{ t('workbench.inputSurface') }}</p>
              <Badge variant="success">{{ t('workbench.auditable') }}</Badge>
            </div>
            <div class="mt-3 space-y-2 font-mono text-[10px] text-foreground/70">
              <p><span class="text-primary">GET</span> /github.com/&lt;owner&gt;/&lt;repo&gt;/...</p>
              <p><span class="text-primary">GET</span> /https://github.com/...</p>
              <p><span class="text-secondary-foreground">GET</span> /api/release</p>
              <p><span class="text-amber-300">POST</span> /api/download-access</p>
              <p><span class="text-sky-300">GET</span> /api/health</p>
            </div>
          </div>

          <div class="mt-6 flex items-start gap-2 text-[10px] leading-5 text-muted-foreground">
            <ShieldCheck class="mt-0.5 size-3.5 shrink-0 text-primary" />
            {{ t('workbench.warning') }}
          </div>
        </aside>
      </div>
    </Card>
  </section>
</template>

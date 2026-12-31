import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { absoluteProxyUrl } from '@/lib/format'

interface DownloadAccessSuccess {
  ok: true
  size: number | null
  captchaRequired: boolean
  verified: boolean
  captchaConfigured: boolean
  thresholdBytes: number
  downloadPath: string | null
}

interface DownloadAccessError {
  ok: false
  error?: {
    code?: string
    message?: string
  }
}

export interface PendingVerifiedDownload {
  proxyPath: string
  fileName?: string
  size: number | null
  thresholdBytes: number
  captchaConfigured: boolean
}

const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? ''

function safeDownloadPath(path: string | null | undefined, fallback: string): string {
  return path && path.startsWith('/') && !path.startsWith('//') ? path : fallback
}

export function useDownloadVerification() {
  const { t, te } = useI18n()
  const busyPath = ref('')
  const dialogOpen = ref(false)
  const pending = ref<PendingVerifiedDownload | null>(null)
  const verifying = ref(false)
  const dialogError = ref('')
  const accessError = ref('')
  const resetSignal = ref(0)

  function translatedError(code: string | undefined, fallbackKey: string): string {
    const key = code ? `errors.${code}` : ''
    return key && te(key) ? t(key) : t(fallbackKey)
  }

  async function requestAccess(proxyPath: string, turnstileToken?: string): Promise<DownloadAccessSuccess> {
    const response = await fetch('/api/download-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        url: proxyPath,
        ...(turnstileToken ? { turnstileToken } : {}),
      }),
    })
    const body = (await response.json().catch(() => null)) as DownloadAccessSuccess | DownloadAccessError | null

    if (!response.ok || !body || body.ok !== true) {
      throw new Error(translatedError(body?.ok === false ? body.error?.code : undefined, 'errors.download_access_failed'))
    }

    return body
  }

  async function beginDownload(
    proxyPath: string,
    fileName?: string,
    options: { notifyOnError?: boolean } = {},
  ): Promise<void> {
    if (busyPath.value || verifying.value) {
      return
    }

    busyPath.value = proxyPath
    dialogError.value = ''
    accessError.value = ''

    try {
      const access = await requestAccess(proxyPath)

      if (access.captchaRequired && !access.verified) {
        pending.value = {
          proxyPath,
          fileName,
          size: access.size,
          thresholdBytes: access.thresholdBytes,
          captchaConfigured: access.captchaConfigured,
        }
        dialogOpen.value = true
        return
      }

      window.location.assign(absoluteProxyUrl(safeDownloadPath(access.downloadPath, proxyPath)))
    } catch (error) {
      const message =
        error instanceof TypeError
          ? t('errors.network')
          : error instanceof Error
            ? error.message
            : t('errors.download_access_failed')

      accessError.value = message

      if (options.notifyOnError ?? true) {
        toast.error(message)
      }
    } finally {
      busyPath.value = ''
    }
  }

  async function submitTurnstileToken(token: string): Promise<void> {
    if (!pending.value || verifying.value) {
      return
    }

    verifying.value = true
    dialogError.value = ''

    try {
      const access = await requestAccess(pending.value.proxyPath, token)

      if (!access.verified) {
        throw new Error(t('verification.failed'))
      }

      const target = absoluteProxyUrl(safeDownloadPath(access.downloadPath, pending.value.proxyPath))
      pending.value = null
      dialogOpen.value = false
      window.location.assign(target)
    } catch (error) {
      dialogError.value = error instanceof Error ? error.message : t('verification.failed')
      resetSignal.value += 1
    } finally {
      verifying.value = false
    }
  }

  function closeDialog(): void {
    if (verifying.value) {
      return
    }

    dialogOpen.value = false
    pending.value = null
    dialogError.value = ''
    accessError.value = ''
  }

  return {
    busyPath,
    dialogOpen,
    pending,
    verifying,
    dialogError,
    accessError,
    resetSignal,
    siteKey: turnstileSiteKey,
    beginDownload,
    submitTurnstileToken,
    closeDialog,
  }
}

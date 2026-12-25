{{- define "vbh.name" -}}{{ .Release.Name }}{{- end -}}
{{- define "vbh.labels" -}}
app.kubernetes.io/name: video-ban-hang
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}
{{- define "vbh.config" -}}
{{- $base := .Files.Get "files/config.yaml" | fromYaml -}}
{{- $scheme := ternary "https" "http" .Values.ingress.tls.enabled -}}
{{- $auto := dict -}}
{{- if .Values.ingress.enabled -}}
{{- $_ := set $auto "storage" (dict "base_url" (printf "%s://%s/static" $scheme .Values.ingress.host)) -}}
{{- end -}}
{{- mergeOverwrite $base $auto .Values.config | toYaml -}}
{{- end -}}

{{- define "studio.fullname" -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "studio.labels" -}}
app.kubernetes.io/part-of: ai-video-studio
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/instance: {{ .Release.Name }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
studio/environment: {{ .Values.global.environment }}
{{- end -}}

{{- define "studio.selector" -}}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/component: {{ .name }}
{{- end -}}

{{/* image: tham số dict(root, image, tag) */}}
{{- define "studio.image" -}}
{{- if contains "/" .image -}}
{{ .image }}
{{- else -}}
{{ .root.Values.global.imageRegistry }}/{{ .image }}:{{ .tag | default .root.Values.global.imageTag }}
{{- end -}}
{{- end -}}

{{/* Env chung cho mọi component của app */}}
{{- define "studio.commonEnv" -}}
{{- $c := .Values.connections -}}
- name: APP_ENV
  value: {{ .Values.global.environment | quote }}
- name: LOG_LEVEL
  value: {{ .Values.global.logLevel | quote }}
- name: DATABASE_URL
  valueFrom: { secretKeyRef: { name: {{ $c.postgres.secret }}, key: uri } }
- name: TEMPORAL_ADDRESS
  value: {{ $c.temporal.address | quote }}
- name: TEMPORAL_NAMESPACE
  value: {{ $c.temporal.namespace | quote }}
- name: S3_ENDPOINT
  value: {{ $c.s3.endpoint | quote }}
- name: S3_PUBLIC_ENDPOINT
  value: {{ $c.s3.publicEndpoint | quote }}
- name: S3_BUCKET
  value: {{ $c.s3.bucket | quote }}
- name: S3_REGION
  value: {{ $c.s3.region | quote }}
- name: S3_PROJECTS_PREFIX
  value: {{ $c.s3.projectsPrefix | quote }}
- name: AWS_ACCESS_KEY_ID
  valueFrom: { secretKeyRef: { name: {{ $c.s3.secret }}, key: {{ $c.s3.accessKeyKey }} } }
- name: AWS_SECRET_ACCESS_KEY
  valueFrom: { secretKeyRef: { name: {{ $c.s3.secret }}, key: {{ $c.s3.secretKeyKey }} } }
{{- if .Values.litellm.enabled }}
- name: LITELLM_BASE_URL
  value: "http://{{ include "studio.fullname" . }}-litellm:4000"
- name: LITELLM_API_KEY
  valueFrom: { secretKeyRef: { name: {{ $c.providerKeysSecret }}, key: LITELLM_MASTER_KEY } }
{{- end }}
- name: PIPELINE_CONFIG
  value: /etc/studio/pipeline.yaml
- name: RENDER_JOB_TEMPLATE
  value: /etc/studio/render-job.yaml
- name: POD_NAMESPACE
  valueFrom: { fieldRef: { fieldPath: metadata.namespace } }
{{- end -}}

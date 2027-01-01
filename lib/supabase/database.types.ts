export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      afirmacion_marcas: {
        Row: {
          afirmacion_id: string
          certeza: string
          creada_en: string
          frase: string | null
          id: string
          marca: string
          origen: string
          por_que: string | null
          red: string
          valor: string
          version_id: number | null
        }
        Insert: {
          afirmacion_id: string
          certeza: string
          creada_en?: string
          frase?: string | null
          id?: string
          marca: string
          origen: string
          por_que?: string | null
          red: string
          valor: string
          version_id?: number | null
        }
        Update: {
          afirmacion_id?: string
          certeza?: string
          creada_en?: string
          frase?: string | null
          id?: string
          marca?: string
          origen?: string
          por_que?: string | null
          red?: string
          valor?: string
          version_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "afirmacion_marcas_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmacion_marcas_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "afirmacion_marcas_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "afirmacion_marcas_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "versiones_de_vocabulario"
            referencedColumns: ["id"]
          },
        ]
      }
      afirmaciones: {
        Row: {
          autor_id: string | null
          cita: string
          creada_en: string
          dolor: string | null
          emocion: string | null
          etiquetas_antiguas: boolean
          evidencia: string
          excluida: boolean
          gancho: string | null
          id: string
          idioma: string | null
          material_id: string
          modelo_vector: string | null
          palabras: unknown
          parecido_provisorio: number | null
          postura: string | null
          publico: string | null
          tema_id: string | null
          tema_provisorio_id: string | null
          texto: string
          tipo: string
          tramo: number
          ubicacion: Json
          vector: string | null
          voz_id: string | null
        }
        Insert: {
          autor_id?: string | null
          cita: string
          creada_en?: string
          dolor?: string | null
          emocion?: string | null
          etiquetas_antiguas?: boolean
          evidencia: string
          excluida?: boolean
          gancho?: string | null
          id?: string
          idioma?: string | null
          material_id: string
          modelo_vector?: string | null
          palabras?: unknown
          parecido_provisorio?: number | null
          postura?: string | null
          publico?: string | null
          tema_id?: string | null
          tema_provisorio_id?: string | null
          texto: string
          tipo: string
          tramo: number
          ubicacion: Json
          vector?: string | null
          voz_id?: string | null
        }
        Update: {
          autor_id?: string | null
          cita?: string
          creada_en?: string
          dolor?: string | null
          emocion?: string | null
          etiquetas_antiguas?: boolean
          evidencia?: string
          excluida?: boolean
          gancho?: string | null
          id?: string
          idioma?: string | null
          material_id?: string
          modelo_vector?: string | null
          palabras?: unknown
          parecido_provisorio?: number | null
          postura?: string | null
          publico?: string | null
          tema_id?: string | null
          tema_provisorio_id?: string | null
          texto?: string
          tipo?: string
          tramo?: number
          ubicacion?: Json
          vector?: string | null
          voz_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "afirmaciones_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["autor_id"]
          },
          {
            foreignKeyName: "afirmaciones_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_voz_id_fkey"
            columns: ["voz_id"]
            isOneToOne: false
            referencedRelation: "voces"
            referencedColumns: ["id"]
          },
        ]
      }
      ajustes: {
        Row: {
          avatar_visto_en: string | null
          avisos_resumen: boolean
          avisos_urgentes: boolean
          debates_nocturnos_activo: boolean
          destinos_por_defecto: string[]
          dias_publicacion: number[]
          enlaces: Json
          fusiones_nocturnas_activas: boolean
          hora_publicacion: string
          id: boolean
          ideas_por_semana: number
          inventario_desde: string
          limite_duro_usd: number | null
          linkedin_conectado_en: string | null
          linkedin_miembro: string | null
          linkedin_nombre: string | null
          linkedin_token_expira_en: string | null
          linkedin_version_avisada: string | null
          meta: string
          meta_cuenta_id: string | null
          meta_token_expira_en: string | null
          motor_semanal_activo: boolean
          perilla_del_buscador: number
          produccion: Json
          revision_de_inventario_avisada: string | null
          ritmo_interes_instagram: number
          ritmo_interes_linkedin: number
          tipos_de_gancho_preferidos: string[]
          tope_mensual_usd: number
          ultima_red: string | null
          usd_por_hora_transcripcion: number
          zona: string
        }
        Insert: {
          avatar_visto_en?: string | null
          avisos_resumen?: boolean
          avisos_urgentes?: boolean
          debates_nocturnos_activo?: boolean
          destinos_por_defecto?: string[]
          dias_publicacion?: number[]
          enlaces?: Json
          fusiones_nocturnas_activas?: boolean
          hora_publicacion?: string
          id?: boolean
          ideas_por_semana?: number
          inventario_desde?: string
          limite_duro_usd?: number | null
          linkedin_conectado_en?: string | null
          linkedin_miembro?: string | null
          linkedin_nombre?: string | null
          linkedin_token_expira_en?: string | null
          linkedin_version_avisada?: string | null
          meta?: string
          meta_cuenta_id?: string | null
          meta_token_expira_en?: string | null
          motor_semanal_activo?: boolean
          perilla_del_buscador?: number
          produccion?: Json
          revision_de_inventario_avisada?: string | null
          ritmo_interes_instagram?: number
          ritmo_interes_linkedin?: number
          tipos_de_gancho_preferidos?: string[]
          tope_mensual_usd?: number
          ultima_red?: string | null
          usd_por_hora_transcripcion?: number
          zona?: string
        }
        Update: {
          avatar_visto_en?: string | null
          avisos_resumen?: boolean
          avisos_urgentes?: boolean
          debates_nocturnos_activo?: boolean
          destinos_por_defecto?: string[]
          dias_publicacion?: number[]
          enlaces?: Json
          fusiones_nocturnas_activas?: boolean
          hora_publicacion?: string
          id?: boolean
          ideas_por_semana?: number
          inventario_desde?: string
          limite_duro_usd?: number | null
          linkedin_conectado_en?: string | null
          linkedin_miembro?: string | null
          linkedin_nombre?: string | null
          linkedin_token_expira_en?: string | null
          linkedin_version_avisada?: string | null
          meta?: string
          meta_cuenta_id?: string | null
          meta_token_expira_en?: string | null
          motor_semanal_activo?: boolean
          perilla_del_buscador?: number
          produccion?: Json
          revision_de_inventario_avisada?: string | null
          ritmo_interes_instagram?: number
          ritmo_interes_linkedin?: number
          tipos_de_gancho_preferidos?: string[]
          tope_mensual_usd?: number
          ultima_red?: string | null
          usd_por_hora_transcripcion?: number
          zona?: string
        }
        Relationships: []
      }
      atribucion_autores: {
        Row: {
          autor_id: string
          creado_en: string
          material_id: string
        }
        Insert: {
          autor_id: string
          creado_en?: string
          material_id: string
        }
        Update: {
          autor_id?: string
          creado_en?: string
          material_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "atribucion_autores_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: true
            referencedRelation: "autores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atribucion_autores_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: true
            referencedRelation: "autores_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atribucion_autores_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: true
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["autor_id"]
          },
          {
            foreignKeyName: "atribucion_autores_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atribucion_autores_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
        ]
      }
      atribuciones: {
        Row: {
          afirmacion_id: string
          aplicada_en: string | null
          autor_anterior: string | null
          clase: string
          creada_en: string
          etiqueta: string | null
          hasta: number | null
          material_id: string
          puntaje: number
          segundo: number | null
          segundo_puntaje: number
          ubicacion_anterior: Json
          voz_anterior: string | null
        }
        Insert: {
          afirmacion_id: string
          aplicada_en?: string | null
          autor_anterior?: string | null
          clase: string
          creada_en?: string
          etiqueta?: string | null
          hasta?: number | null
          material_id: string
          puntaje: number
          segundo?: number | null
          segundo_puntaje: number
          ubicacion_anterior: Json
          voz_anterior?: string | null
        }
        Update: {
          afirmacion_id?: string
          aplicada_en?: string | null
          autor_anterior?: string | null
          clase?: string
          creada_en?: string
          etiqueta?: string | null
          hasta?: number | null
          material_id?: string
          puntaje?: number
          segundo?: number | null
          segundo_puntaje?: number
          ubicacion_anterior?: Json
          voz_anterior?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atribuciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atribuciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "atribuciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "atribuciones_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atribuciones_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
        ]
      }
      autores: {
        Row: {
          alias: string[]
          borrar_desde: string | null
          creado_en: string
          creado_por: string | null
          credencial: string | null
          id: string
          nombre: string
          nombre_normalizado: string | null
          tipo: string
        }
        Insert: {
          alias?: string[]
          borrar_desde?: string | null
          creado_en?: string
          creado_por?: string | null
          credencial?: string | null
          id?: string
          nombre: string
          nombre_normalizado?: string | null
          tipo: string
        }
        Update: {
          alias?: string[]
          borrar_desde?: string | null
          creado_en?: string
          creado_por?: string | null
          credencial?: string | null
          id?: string
          nombre?: string
          nombre_normalizado?: string | null
          tipo?: string
        }
        Relationships: []
      }
      avisos: {
        Row: {
          canal: string | null
          clave: string
          creado_en: string
          enviado_en: string | null
          id: string
          leido_en: string | null
          mensaje: string
          pieza_id: string | null
          tipo: string
        }
        Insert: {
          canal?: string | null
          clave: string
          creado_en?: string
          enviado_en?: string | null
          id?: string
          leido_en?: string | null
          mensaje: string
          pieza_id?: string | null
          tipo: string
        }
        Update: {
          canal?: string | null
          clave?: string
          creado_en?: string
          enviado_en?: string | null
          id?: string
          leido_en?: string | null
          mensaje?: string
          pieza_id?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "avisos_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      avisos_a_federico: {
        Row: {
          clave: string
          creado_en: string
          entidad_id: string
          enviado_en: string | null
          id: string
          reclamado_en: string | null
          tipo: string
        }
        Insert: {
          clave: string
          creado_en?: string
          entidad_id: string
          enviado_en?: string | null
          id?: string
          reclamado_en?: string | null
          tipo: string
        }
        Update: {
          clave?: string
          creado_en?: string
          entidad_id?: string
          enviado_en?: string | null
          id?: string
          reclamado_en?: string | null
          tipo?: string
        }
        Relationships: []
      }
      borradores_de_pilar: {
        Row: {
          creado_en: string
          creado_por: string | null
          decidido_en: string | null
          descripcion: string
          estado: string
          id: string
          nombre: string
          nombre_corto: string
          peso: number
          pilar_id: string | null
          red: string
        }
        Insert: {
          creado_en?: string
          creado_por?: string | null
          decidido_en?: string | null
          descripcion: string
          estado?: string
          id?: string
          nombre: string
          nombre_corto: string
          peso: number
          pilar_id?: string | null
          red: string
        }
        Update: {
          creado_en?: string
          creado_por?: string | null
          decidido_en?: string | null
          descripcion?: string
          estado?: string
          id?: string
          nombre?: string
          nombre_corto?: string
          peso?: number
          pilar_id?: string | null
          red?: string
        }
        Relationships: [
          {
            foreignKeyName: "borradores_de_pilar_pilar_id_fkey"
            columns: ["pilar_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "borradores_de_pilar_pilar_id_fkey"
            columns: ["pilar_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pilar_id"]
          },
        ]
      }
      borradores_de_red: {
        Row: {
          conexion: string
          creado_en: string
          creado_por: string | null
          decidido_en: string | null
          estado: string
          id: string
          manual: string
          nombre: string
          receta: string
        }
        Insert: {
          conexion?: string
          creado_en?: string
          creado_por?: string | null
          decidido_en?: string | null
          estado?: string
          id?: string
          manual?: string
          nombre: string
          receta?: string
        }
        Update: {
          conexion?: string
          creado_en?: string
          creado_por?: string | null
          decidido_en?: string | null
          estado?: string
          id?: string
          manual?: string
          nombre?: string
          receta?: string
        }
        Relationships: []
      }
      busqueda_eventos: {
        Row: {
          afirmacion_id: string
          busqueda_id: string
          creado_en: string
          id: string
          tipo: string
        }
        Insert: {
          afirmacion_id: string
          busqueda_id: string
          creado_en?: string
          id?: string
          tipo: string
        }
        Update: {
          afirmacion_id?: string
          busqueda_id?: string
          creado_en?: string
          id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "busqueda_eventos_busqueda_id_afirmacion_id_fkey"
            columns: ["busqueda_id", "afirmacion_id"]
            isOneToOne: false
            referencedRelation: "busqueda_resultados"
            referencedColumns: ["busqueda_id", "afirmacion_id"]
          },
        ]
      }
      busqueda_resultados: {
        Row: {
          afirmacion_id: string
          bajo_umbral: boolean
          bloque: string
          busqueda_id: string
          camino: Json | null
          puesto: number
          puesto_sin_reranker: number | null
          puntaje_reranker: number | null
          similitud: number | null
          via: string | null
        }
        Insert: {
          afirmacion_id: string
          bajo_umbral?: boolean
          bloque?: string
          busqueda_id: string
          camino?: Json | null
          puesto: number
          puesto_sin_reranker?: number | null
          puntaje_reranker?: number | null
          similitud?: number | null
          via?: string | null
        }
        Update: {
          afirmacion_id?: string
          bajo_umbral?: boolean
          bloque?: string
          busqueda_id?: string
          camino?: Json | null
          puesto?: number
          puesto_sin_reranker?: number | null
          puntaje_reranker?: number | null
          similitud?: number | null
          via?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "busqueda_resultados_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "busqueda_resultados_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "busqueda_resultados_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "busqueda_resultados_busqueda_id_fkey"
            columns: ["busqueda_id"]
            isOneToOne: false
            referencedRelation: "busquedas"
            referencedColumns: ["id"]
          },
        ]
      }
      busqueda_terminos: {
        Row: {
          creado_en: string
          id: string
          modelo: string
          texto_normalizado: string
          usado_en: string
          veces_usado: number
          vector: string
        }
        Insert: {
          creado_en?: string
          id?: string
          modelo: string
          texto_normalizado: string
          usado_en?: string
          veces_usado?: number
          vector: string
        }
        Update: {
          creado_en?: string
          id?: string
          modelo?: string
          texto_normalizado?: string
          usado_en?: string
          veces_usado?: number
          vector?: string
        }
        Relationships: []
      }
      busquedas: {
        Row: {
          con_reranker: boolean
          costo_usd: number
          creada_en: string
          filtros: Json
          frase: string | null
          id: string
          modo: string
          motivo_modo: string | null
          origen: string
          perilla: number | null
          ver_ocultas: boolean
        }
        Insert: {
          con_reranker?: boolean
          costo_usd?: number
          creada_en?: string
          filtros?: Json
          frase?: string | null
          id?: string
          modo: string
          motivo_modo?: string | null
          origen?: string
          perilla?: number | null
          ver_ocultas?: boolean
        }
        Update: {
          con_reranker?: boolean
          costo_usd?: number
          creada_en?: string
          filtros?: Json
          frase?: string | null
          id?: string
          modo?: string
          motivo_modo?: string | null
          origen?: string
          perilla?: number | null
          ver_ocultas?: boolean
        }
        Relationships: []
      }
      calibraciones_de_parecido: {
        Row: {
          creada_en: string
          fusion: number
          grupo: number
          modelo: string
          motivo: string
          pilar_provisorio: number
          prueba_id: string | null
          puente_max: number
          puente_min: number
          tema: number
          territorio_nuevo: number
          version: number
          vigente: boolean
        }
        Insert: {
          creada_en?: string
          fusion: number
          grupo: number
          modelo: string
          motivo: string
          pilar_provisorio?: number
          prueba_id?: string | null
          puente_max: number
          puente_min: number
          tema: number
          territorio_nuevo?: number
          version: number
          vigente?: boolean
        }
        Update: {
          creada_en?: string
          fusion?: number
          grupo?: number
          modelo?: string
          motivo?: string
          pilar_provisorio?: number
          prueba_id?: string | null
          puente_max?: number
          puente_min?: number
          tema?: number
          territorio_nuevo?: number
          version?: number
          vigente?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "calibraciones_de_parecido_prueba_id_fkey"
            columns: ["prueba_id"]
            isOneToOne: false
            referencedRelation: "pruebas_de_modelo"
            referencedColumns: ["id"]
          },
        ]
      }
      carruseles: {
        Row: {
          armado_empezo_en: string | null
          armado_pedido_en: string | null
          creado_en: string
          diseno: Json
          estado: string
          hash_texto: string
          id: string
          laminas: Json
          origen: string
          pdf_clave: string | null
          pedido: string | null
          pieza_id: string
          png_claves: string[]
          texto_post: string
          version: number
        }
        Insert: {
          armado_empezo_en?: string | null
          armado_pedido_en?: string | null
          creado_en?: string
          diseno?: Json
          estado?: string
          hash_texto: string
          id?: string
          laminas: Json
          origen: string
          pdf_clave?: string | null
          pedido?: string | null
          pieza_id: string
          png_claves?: string[]
          texto_post: string
          version: number
        }
        Update: {
          armado_empezo_en?: string | null
          armado_pedido_en?: string | null
          creado_en?: string
          diseno?: Json
          estado?: string
          hash_texto?: string
          id?: string
          laminas?: Json
          origen?: string
          pdf_clave?: string | null
          pedido?: string | null
          pieza_id?: string
          png_claves?: string[]
          texto_post?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "carruseles_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carruseles_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      categorias: {
        Row: {
          activa: boolean
          creada_en: string
          creada_por: string | null
          descripcion: string | null
          es_capa: boolean
          es_pilar: boolean
          id: string
          nombre: string
          nombre_corto: string | null
          nombre_normalizado: string | null
          orden: number | null
          red: string | null
          slug: string
        }
        Insert: {
          activa?: boolean
          creada_en?: string
          creada_por?: string | null
          descripcion?: string | null
          es_capa?: boolean
          es_pilar?: boolean
          id?: string
          nombre: string
          nombre_corto?: string | null
          nombre_normalizado?: string | null
          orden?: number | null
          red?: string | null
          slug: string
        }
        Update: {
          activa?: boolean
          creada_en?: string
          creada_por?: string | null
          descripcion?: string | null
          es_capa?: boolean
          es_pilar?: boolean
          id?: string
          nombre?: string
          nombre_corto?: string | null
          nombre_normalizado?: string | null
          orden?: number | null
          red?: string | null
          slug?: string
        }
        Relationships: []
      }
      clics_enlace_dia: {
        Row: {
          clics: number
          dia: string
          enlace: string
        }
        Insert: {
          clics?: number
          dia: string
          enlace: string
        }
        Update: {
          clics?: number
          dia?: string
          enlace?: string
        }
        Relationships: []
      }
      coleccion_afirmaciones: {
        Row: {
          afirmacion_id: string
          agregada_en: string
          coleccion_id: string
          tema_puente_id: string | null
        }
        Insert: {
          afirmacion_id: string
          agregada_en?: string
          coleccion_id: string
          tema_puente_id?: string | null
        }
        Update: {
          afirmacion_id?: string
          agregada_en?: string
          coleccion_id?: string
          tema_puente_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coleccion_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coleccion_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "coleccion_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "coleccion_afirmaciones_coleccion_id_fkey"
            columns: ["coleccion_id"]
            isOneToOne: false
            referencedRelation: "colecciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coleccion_afirmaciones_tema_puente_id_fkey"
            columns: ["tema_puente_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coleccion_afirmaciones_tema_puente_id_fkey"
            columns: ["tema_puente_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      colecciones: {
        Row: {
          actualizada_en: string
          creada_en: string
          id: string
          nombre: string
        }
        Insert: {
          actualizada_en?: string
          creada_en?: string
          id?: string
          nombre: string
        }
        Update: {
          actualizada_en?: string
          creada_en?: string
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      combinaciones: {
        Row: {
          creada_en: string
          creada_por: string
          entrada: string
          id: string
          idea_origen: string | null
          propuesta_por: string
          sugerencia_id: string | null
          temas: string[]
        }
        Insert: {
          creada_en?: string
          creada_por: string
          entrada: string
          id?: string
          idea_origen?: string | null
          propuesta_por?: string
          sugerencia_id?: string | null
          temas: string[]
        }
        Update: {
          creada_en?: string
          creada_por?: string
          entrada?: string
          id?: string
          idea_origen?: string | null
          propuesta_por?: string
          sugerencia_id?: string | null
          temas?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "combinaciones_idea_origen_fkey"
            columns: ["idea_origen"]
            isOneToOne: false
            referencedRelation: "ideas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combinaciones_sugerencia_id_fkey"
            columns: ["sugerencia_id"]
            isOneToOne: false
            referencedRelation: "taller_sugerencias"
            referencedColumns: ["id"]
          },
        ]
      }
      consultas: {
        Row: {
          anotada_en: string
          id: string
        }
        Insert: {
          anotada_en?: string
          id?: string
        }
        Update: {
          anotada_en?: string
          id?: string
        }
        Relationships: []
      }
      correcciones_de_etiqueta: {
        Row: {
          accion: string
          afirmacion_id: string
          antes: string | null
          campo: string
          certeza_antes: string | null
          creada_en: string
          despues: string | null
          frase_antes: string | null
          frase_despues: string | null
          id: string
          marca_id: string | null
          por_que: string | null
          red: string
          version_id: number | null
        }
        Insert: {
          accion: string
          afirmacion_id: string
          antes?: string | null
          campo: string
          certeza_antes?: string | null
          creada_en?: string
          despues?: string | null
          frase_antes?: string | null
          frase_despues?: string | null
          id?: string
          marca_id?: string | null
          por_que?: string | null
          red: string
          version_id?: number | null
        }
        Update: {
          accion?: string
          afirmacion_id?: string
          antes?: string | null
          campo?: string
          certeza_antes?: string | null
          creada_en?: string
          despues?: string | null
          frase_antes?: string | null
          frase_despues?: string | null
          id?: string
          marca_id?: string | null
          por_que?: string | null
          red?: string
          version_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "correcciones_de_etiqueta_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "correcciones_de_etiqueta_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "correcciones_de_etiqueta_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "correcciones_de_etiqueta_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "versiones_de_vocabulario"
            referencedColumns: ["id"]
          },
        ]
      }
      debate_pares: {
        Row: {
          afirmacion_a: string
          afirmacion_b: string
          depende_de: string[]
          huella_a: string
          huella_b: string
          mismo_tema: boolean
          modelo: string
          razon: string
          revisado_en: string
          seguro: boolean
          similitud: number
          veredicto: string
          version_prompt: string
        }
        Insert: {
          afirmacion_a: string
          afirmacion_b: string
          depende_de?: string[]
          huella_a: string
          huella_b: string
          mismo_tema: boolean
          modelo: string
          razon: string
          revisado_en?: string
          seguro: boolean
          similitud: number
          veredicto: string
          version_prompt: string
        }
        Update: {
          afirmacion_a?: string
          afirmacion_b?: string
          depende_de?: string[]
          huella_a?: string
          huella_b?: string
          mismo_tema?: boolean
          modelo?: string
          razon?: string
          revisado_en?: string
          seguro?: boolean
          similitud?: number
          veredicto?: string
          version_prompt?: string
        }
        Relationships: [
          {
            foreignKeyName: "debate_pares_afirmacion_a_fkey"
            columns: ["afirmacion_a"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debate_pares_afirmacion_a_fkey"
            columns: ["afirmacion_a"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "debate_pares_afirmacion_a_fkey"
            columns: ["afirmacion_a"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "debate_pares_afirmacion_b_fkey"
            columns: ["afirmacion_b"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debate_pares_afirmacion_b_fkey"
            columns: ["afirmacion_b"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "debate_pares_afirmacion_b_fkey"
            columns: ["afirmacion_b"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
        ]
      }
      decisiones_de_tema: {
        Row: {
          afirmacion_id: string | null
          decidida_en: string
          decidida_por: string
          id: string
          otro_tema_id: string | null
          otro_tema_nombre: string | null
          tema_id: string | null
          tema_nombre: string
          tipo: string
        }
        Insert: {
          afirmacion_id?: string | null
          decidida_en?: string
          decidida_por?: string
          id?: string
          otro_tema_id?: string | null
          otro_tema_nombre?: string | null
          tema_id?: string | null
          tema_nombre: string
          tipo: string
        }
        Update: {
          afirmacion_id?: string | null
          decidida_en?: string
          decidida_por?: string
          id?: string
          otro_tema_id?: string | null
          otro_tema_nombre?: string | null
          tema_id?: string | null
          tema_nombre?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "decisiones_de_tema_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisiones_de_tema_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "decisiones_de_tema_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "decisiones_de_tema_otro_tema_id_fkey"
            columns: ["otro_tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisiones_de_tema_otro_tema_id_fkey"
            columns: ["otro_tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisiones_de_tema_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisiones_de_tema_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      embeddings_ficha: {
        Row: {
          creado_en: string
          material_id: string
          modelo: string
          vector: string
        }
        Insert: {
          creado_en?: string
          material_id: string
          modelo: string
          vector: string
        }
        Update: {
          creado_en?: string
          material_id?: string
          modelo?: string
          vector?: string
        }
        Relationships: [
          {
            foreignKeyName: "embeddings_ficha_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: true
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "embeddings_ficha_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: true
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
        ]
      }
      eventos: {
        Row: {
          actor_rol: string
          actor_usuario: string | null
          datos: Json | null
          en: string
          id: number
          operacion: string
          pieza_id: string | null
          tabla: string
        }
        Insert: {
          actor_rol: string
          actor_usuario?: string | null
          datos?: Json | null
          en?: string
          id?: never
          operacion: string
          pieza_id?: string | null
          tabla: string
        }
        Update: {
          actor_rol?: string
          actor_usuario?: string | null
          datos?: Json | null
          en?: string
          id?: never
          operacion?: string
          pieza_id?: string | null
          tabla?: string
        }
        Relationships: []
      }
      fechas_propuestas: {
        Row: {
          pieza_id: string
          propuesta_en: string
          publicar_en: string
        }
        Insert: {
          pieza_id: string
          propuesta_en?: string
          publicar_en: string
        }
        Update: {
          pieza_id?: string
          propuesta_en?: string
          publicar_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "fechas_propuestas_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: true
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fechas_propuestas_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: true
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      fichas: {
        Row: {
          citas: Json
          editada_en: string | null
          editada_por: string | null
          fuente: Json
          ideas_clave: Json
          material_id: string
          resumen: string
        }
        Insert: {
          citas: Json
          editada_en?: string | null
          editada_por?: string | null
          fuente: Json
          ideas_clave: Json
          material_id: string
          resumen: string
        }
        Update: {
          citas?: Json
          editada_en?: string | null
          editada_por?: string | null
          fuente?: Json
          ideas_clave?: Json
          material_id?: string
          resumen?: string
        }
        Relationships: [
          {
            foreignKeyName: "fichas_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: true
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: true
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
        ]
      }
      fuentes: {
        Row: {
          anio: number | null
          creado_en: string
          creado_por: string | null
          enlace: string | null
          id: string
          nombre: string
          nombre_normalizado: string | null
          organizador: string | null
        }
        Insert: {
          anio?: number | null
          creado_en?: string
          creado_por?: string | null
          enlace?: string | null
          id?: string
          nombre: string
          nombre_normalizado?: string | null
          organizador?: string | null
        }
        Update: {
          anio?: number | null
          creado_en?: string
          creado_por?: string | null
          enlace?: string | null
          id?: string
          nombre?: string
          nombre_normalizado?: string | null
          organizador?: string | null
        }
        Relationships: []
      }
      fusiones: {
        Row: {
          alias_agregados: string[] | null
          aplicada_en: string | null
          creada_en: string
          decidida_en: string | null
          delicada: boolean
          deshecha_en: string | null
          encadenados: string[] | null
          estado: string
          ganador_id: string
          id: string
          modelo: string | null
          motivo_delicada: string | null
          origen: string
          parecido: number | null
          perdedor_id: string
          pilares_ganador: Json | null
          pilares_ganador_despues: Json | null
          pilares_perdedor: Json | null
          razon: string | null
          seguro: boolean | null
          veredicto: string | null
          veredicto_coni: string | null
          version_prompt: string | null
        }
        Insert: {
          alias_agregados?: string[] | null
          aplicada_en?: string | null
          creada_en?: string
          decidida_en?: string | null
          delicada?: boolean
          deshecha_en?: string | null
          encadenados?: string[] | null
          estado?: string
          ganador_id: string
          id?: string
          modelo?: string | null
          motivo_delicada?: string | null
          origen: string
          parecido?: number | null
          perdedor_id: string
          pilares_ganador?: Json | null
          pilares_ganador_despues?: Json | null
          pilares_perdedor?: Json | null
          razon?: string | null
          seguro?: boolean | null
          veredicto?: string | null
          veredicto_coni?: string | null
          version_prompt?: string | null
        }
        Update: {
          alias_agregados?: string[] | null
          aplicada_en?: string | null
          creada_en?: string
          decidida_en?: string | null
          delicada?: boolean
          deshecha_en?: string | null
          encadenados?: string[] | null
          estado?: string
          ganador_id?: string
          id?: string
          modelo?: string | null
          motivo_delicada?: string | null
          origen?: string
          parecido?: number | null
          perdedor_id?: string
          pilares_ganador?: Json | null
          pilares_ganador_despues?: Json | null
          pilares_perdedor?: Json | null
          razon?: string | null
          seguro?: boolean | null
          veredicto?: string | null
          veredicto_coni?: string | null
          version_prompt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fusiones_ganador_id_fkey"
            columns: ["ganador_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fusiones_ganador_id_fkey"
            columns: ["ganador_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fusiones_perdedor_id_fkey"
            columns: ["perdedor_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fusiones_perdedor_id_fkey"
            columns: ["perdedor_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      fusiones_afirmaciones: {
        Row: {
          afirmacion_id: string
          fusion_id: string
          tema_origen: string
        }
        Insert: {
          afirmacion_id: string
          fusion_id: string
          tema_origen: string
        }
        Update: {
          afirmacion_id?: string
          fusion_id?: string
          tema_origen?: string
        }
        Relationships: [
          {
            foreignKeyName: "fusiones_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fusiones_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "fusiones_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "fusiones_afirmaciones_fusion_id_fkey"
            columns: ["fusion_id"]
            isOneToOne: false
            referencedRelation: "fusiones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fusiones_afirmaciones_tema_origen_fkey"
            columns: ["tema_origen"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fusiones_afirmaciones_tema_origen_fkey"
            columns: ["tema_origen"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      ganchos: {
        Row: {
          afirmacion_id: string
          certeza: string
          creada_en: string
          frase_exacta: string
          frase_sin_gancho: string
          id: string
          origen: string
          tipo: string
          version_id: number
        }
        Insert: {
          afirmacion_id: string
          certeza: string
          creada_en?: string
          frase_exacta: string
          frase_sin_gancho: string
          id?: string
          origen: string
          tipo: string
          version_id: number
        }
        Update: {
          afirmacion_id?: string
          certeza?: string
          creada_en?: string
          frase_exacta?: string
          frase_sin_gancho?: string
          id?: string
          origen?: string
          tipo?: string
          version_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "ganchos_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ganchos_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "ganchos_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "ganchos_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "versiones_de_vocabulario"
            referencedColumns: ["id"]
          },
        ]
      }
      ganchos_favoritos: {
        Row: {
          afirmacion_id: string
          creado_en: string
        }
        Insert: {
          afirmacion_id: string
          creado_en?: string
        }
        Update: {
          afirmacion_id?: string
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ganchos_favoritos_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ganchos_favoritos_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "ganchos_favoritos_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: true
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
        ]
      }
      gastos: {
        Row: {
          clave: string
          creado_en: string
          estado: string
          estimado_usd: number
          id: number
          lote_id: string | null
          mes: string
          paso: string
          pieza_id: string | null
          proveedor: string
          real_usd: number | null
          reservado_por: string | null
          sin_cobro: boolean
        }
        Insert: {
          clave: string
          creado_en?: string
          estado?: string
          estimado_usd: number
          id?: never
          lote_id?: string | null
          mes: string
          paso: string
          pieza_id?: string | null
          proveedor: string
          real_usd?: number | null
          reservado_por?: string | null
          sin_cobro?: boolean
        }
        Update: {
          clave?: string
          creado_en?: string
          estado?: string
          estimado_usd?: number
          id?: never
          lote_id?: string | null
          mes?: string
          paso?: string
          pieza_id?: string | null
          proveedor?: string
          real_usd?: number | null
          reservado_por?: string | null
          sin_cobro?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "gastos_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      guias: {
        Row: {
          creada_en: string
          texto: string
          version: number
          vigente: boolean
        }
        Insert: {
          creada_en?: string
          texto: string
          version: number
          vigente?: boolean
        }
        Update: {
          creada_en?: string
          texto?: string
          version?: number
          vigente?: boolean
        }
        Relationships: []
      }
      guion_versiones: {
        Row: {
          autor: string
          creada_en: string
          creada_por: string | null
          guion: string
          numero: number
          pieza_id: string
          texto: string | null
        }
        Insert: {
          autor: string
          creada_en?: string
          creada_por?: string | null
          guion: string
          numero: number
          pieza_id: string
          texto?: string | null
        }
        Update: {
          autor?: string
          creada_en?: string
          creada_por?: string | null
          guion?: string
          numero?: number
          pieza_id?: string
          texto?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guion_versiones_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guion_versiones_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      huellas_anteriores: {
        Row: {
          afirmacion_id: string | null
          guardadas_en: string
          id: number
          modelo: string
          prueba_id: string
          tema_id: string | null
          vector: string
          version_calibracion: number
        }
        Insert: {
          afirmacion_id?: string | null
          guardadas_en?: string
          id?: never
          modelo: string
          prueba_id: string
          tema_id?: string | null
          vector: string
          version_calibracion: number
        }
        Update: {
          afirmacion_id?: string | null
          guardadas_en?: string
          id?: never
          modelo?: string
          prueba_id?: string
          tema_id?: string | null
          vector?: string
          version_calibracion?: number
        }
        Relationships: [
          {
            foreignKeyName: "huellas_anteriores_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "huellas_anteriores_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "huellas_anteriores_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "huellas_anteriores_prueba_id_fkey"
            columns: ["prueba_id"]
            isOneToOne: false
            referencedRelation: "pruebas_de_modelo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "huellas_anteriores_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "huellas_anteriores_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "huellas_anteriores_version_calibracion_fkey"
            columns: ["version_calibracion"]
            isOneToOne: false
            referencedRelation: "calibraciones_de_parecido"
            referencedColumns: ["version"]
          },
        ]
      }
      huellas_candidatas: {
        Row: {
          afirmacion_id: string
          id: number
          modelo: string
          prueba_id: string
          vector: string
        }
        Insert: {
          afirmacion_id: string
          id?: never
          modelo: string
          prueba_id: string
          vector: string
        }
        Update: {
          afirmacion_id?: string
          id?: never
          modelo?: string
          prueba_id?: string
          vector?: string
        }
        Relationships: [
          {
            foreignKeyName: "huellas_candidatas_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "huellas_candidatas_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "huellas_candidatas_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "huellas_candidatas_prueba_id_fkey"
            columns: ["prueba_id"]
            isOneToOne: false
            referencedRelation: "pruebas_de_modelo"
            referencedColumns: ["id"]
          },
        ]
      }
      ideas: {
        Row: {
          alertas: Json
          angulo_id: string | null
          combinacion_id: string | null
          creada_en: string
          descartada_en: string | null
          descartada_por: string | null
          estado: string
          fijada_en: string | null
          formato: string
          fuentes: Json
          fuerza: string
          gancho: string
          id: string
          motivo_descarte: string | null
          numero: number | null
          origen: string
          pilar: string
          semana: string | null
          tema: string
          teoria_id: string | null
        }
        Insert: {
          alertas?: Json
          angulo_id?: string | null
          combinacion_id?: string | null
          creada_en?: string
          descartada_en?: string | null
          descartada_por?: string | null
          estado?: string
          fijada_en?: string | null
          formato?: string
          fuentes?: Json
          fuerza: string
          gancho: string
          id?: string
          motivo_descarte?: string | null
          numero?: number | null
          origen?: string
          pilar: string
          semana?: string | null
          tema?: string
          teoria_id?: string | null
        }
        Update: {
          alertas?: Json
          angulo_id?: string | null
          combinacion_id?: string | null
          creada_en?: string
          descartada_en?: string | null
          descartada_por?: string | null
          estado?: string
          fijada_en?: string | null
          formato?: string
          fuentes?: Json
          fuerza?: string
          gancho?: string
          id?: string
          motivo_descarte?: string | null
          numero?: number | null
          origen?: string
          pilar?: string
          semana?: string | null
          tema?: string
          teoria_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ideas_angulo_id_fkey"
            columns: ["angulo_id"]
            isOneToOne: false
            referencedRelation: "pilar_angulos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ideas_combinacion_id_fkey"
            columns: ["combinacion_id"]
            isOneToOne: false
            referencedRelation: "combinaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ideas_pilar_fkey"
            columns: ["pilar"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "ideas_teoria_id_fkey"
            columns: ["teoria_id"]
            isOneToOne: false
            referencedRelation: "teorias"
            referencedColumns: ["id"]
          },
        ]
      }
      ideas_pilar_antes: {
        Row: {
          idea_id: string
          lote: string
          pilar: string
        }
        Insert: {
          idea_id: string
          lote: string
          pilar: string
        }
        Update: {
          idea_id?: string
          lote?: string
          pilar?: string
        }
        Relationships: [
          {
            foreignKeyName: "ideas_pilar_antes_idea_id_fkey"
            columns: ["idea_id"]
            isOneToOne: false
            referencedRelation: "ideas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ideas_pilar_antes_lote_fkey"
            columns: ["lote"]
            isOneToOne: false
            referencedRelation: "lotes_de_pilares"
            referencedColumns: ["lote"]
          },
          {
            foreignKeyName: "ideas_pilar_antes_pilar_fkey"
            columns: ["pilar"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["slug"]
          },
        ]
      }
      intervenciones: {
        Row: {
          canal: string
          en: string
          id: number
          pieza_id: string | null
          que: string
          quien: string
          registrada_por: string | null
        }
        Insert: {
          canal: string
          en?: string
          id?: never
          pieza_id?: string | null
          que: string
          quien: string
          registrada_por?: string | null
        }
        Update: {
          canal?: string
          en?: string
          id?: never
          pieza_id?: string | null
          que?: string
          quien?: string
          registrada_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "intervenciones_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervenciones_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      inventario_de_datos: {
        Row: {
          actualizado_en: string
          actualizado_por: string | null
          clave: string
          dato: string
          id: string
          orden: number
          pais: string
          pais_confirmado: boolean
          para_que: string
          plazo: string
          plazo_dias: number | null
          proveedor: string
          regla_de_borrado: string | null
        }
        Insert: {
          actualizado_en?: string
          actualizado_por?: string | null
          clave: string
          dato: string
          id?: string
          orden: number
          pais: string
          pais_confirmado?: boolean
          para_que: string
          plazo: string
          plazo_dias?: number | null
          proveedor: string
          regla_de_borrado?: string | null
        }
        Update: {
          actualizado_en?: string
          actualizado_por?: string | null
          clave?: string
          dato?: string
          id?: string
          orden?: number
          pais?: string
          pais_confirmado?: boolean
          para_que?: string
          plazo?: string
          plazo_dias?: number | null
          proveedor?: string
          regla_de_borrado?: string | null
        }
        Relationships: []
      }
      limites_del_mes: {
        Row: {
          fijado_en: string
          fijado_por: string
          limite_usd: number
          mes: string
        }
        Insert: {
          fijado_en?: string
          fijado_por: string
          limite_usd: number
          mes: string
        }
        Update: {
          fijado_en?: string
          fijado_por?: string
          limite_usd?: number
          mes?: string
        }
        Relationships: []
      }
      lote_de_etiquetas_items: {
        Row: {
          afirmacion_id: string
          campo: string
          lote_id: string
          marca_id: string | null
          motivo: string
          posicion: number
          red: string
        }
        Insert: {
          afirmacion_id: string
          campo: string
          lote_id: string
          marca_id?: string | null
          motivo: string
          posicion: number
          red: string
        }
        Update: {
          afirmacion_id?: string
          campo?: string
          lote_id?: string
          marca_id?: string | null
          motivo?: string
          posicion?: number
          red?: string
        }
        Relationships: [
          {
            foreignKeyName: "lote_de_etiquetas_items_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_de_etiquetas_items_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "lote_de_etiquetas_items_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "lote_de_etiquetas_items_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lotes_de_etiquetas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_de_etiquetas_items_marca_id_fkey"
            columns: ["marca_id"]
            isOneToOne: false
            referencedRelation: "afirmacion_marcas"
            referencedColumns: ["id"]
          },
        ]
      }
      lote_de_preguntas_items: {
        Row: {
          lote_id: string
          posicion: number
          red: string
          tema_id: string
          tipo: string
        }
        Insert: {
          lote_id: string
          posicion: number
          red: string
          tema_id: string
          tipo?: string
        }
        Update: {
          lote_id?: string
          posicion?: number
          red?: string
          tema_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "lote_de_preguntas_items_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lotes_de_preguntas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_de_preguntas_items_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_de_preguntas_items_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      lote_de_voces_items: {
        Row: {
          lote_id: string
          posicion: number
          voz_id: string
        }
        Insert: {
          lote_id: string
          posicion: number
          voz_id: string
        }
        Update: {
          lote_id?: string
          posicion?: number
          voz_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lote_de_voces_items_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lotes_de_etiquetas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_de_voces_items_voz_id_fkey"
            columns: ["voz_id"]
            isOneToOne: false
            referencedRelation: "voces"
            referencedColumns: ["id"]
          },
        ]
      }
      lote_pilares_retirados: {
        Row: {
          lote: string
          pilar_id: string
        }
        Insert: {
          lote: string
          pilar_id: string
        }
        Update: {
          lote?: string
          pilar_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lote_pilares_retirados_lote_fkey"
            columns: ["lote"]
            isOneToOne: false
            referencedRelation: "lotes_de_pilares"
            referencedColumns: ["lote"]
          },
          {
            foreignKeyName: "lote_pilares_retirados_pilar_id_fkey"
            columns: ["pilar_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lote_pilares_retirados_pilar_id_fkey"
            columns: ["pilar_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pilar_id"]
          },
        ]
      }
      lotes: {
        Row: {
          archivos: number
          autor_id: string | null
          cancelado_en: string | null
          creado_en: string
          creado_por: string
          declaracion_sin_pacientes_en: string
          desglose: Json
          estimado_max_usd: number
          estimado_min_usd: number
          fuente_id: string | null
          id: string
          motivo_pausa: string | null
          pausado_en: string | null
          repetidos: number
          rol: string
          sin_subir: number
          subida_cerrada_en: string | null
          subida_cortada: boolean
          terminado_en: string | null
          tope_usd: number | null
        }
        Insert: {
          archivos: number
          autor_id?: string | null
          cancelado_en?: string | null
          creado_en?: string
          creado_por?: string
          declaracion_sin_pacientes_en?: string
          desglose: Json
          estimado_max_usd: number
          estimado_min_usd: number
          fuente_id?: string | null
          id?: string
          motivo_pausa?: string | null
          pausado_en?: string | null
          repetidos?: number
          rol: string
          sin_subir?: number
          subida_cerrada_en?: string | null
          subida_cortada?: boolean
          terminado_en?: string | null
          tope_usd?: number | null
        }
        Update: {
          archivos?: number
          autor_id?: string | null
          cancelado_en?: string | null
          creado_en?: string
          creado_por?: string
          declaracion_sin_pacientes_en?: string
          desglose?: Json
          estimado_max_usd?: number
          estimado_min_usd?: number
          fuente_id?: string | null
          id?: string
          motivo_pausa?: string | null
          pausado_en?: string | null
          repetidos?: number
          rol?: string
          sin_subir?: number
          subida_cerrada_en?: string | null
          subida_cortada?: boolean
          terminado_en?: string | null
          tope_usd?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "lotes_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lotes_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lotes_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["autor_id"]
          },
          {
            foreignKeyName: "lotes_fuente_id_fkey"
            columns: ["fuente_id"]
            isOneToOne: false
            referencedRelation: "fuentes"
            referencedColumns: ["id"]
          },
        ]
      }
      lotes_de_etiquetas: {
        Row: {
          creado_en: string
          id: string
          semana: string
        }
        Insert: {
          creado_en?: string
          id?: string
          semana: string
        }
        Update: {
          creado_en?: string
          id?: string
          semana?: string
        }
        Relationships: []
      }
      lotes_de_pilares: {
        Row: {
          aplicado_en: string
          lote: string
        }
        Insert: {
          aplicado_en?: string
          lote: string
        }
        Update: {
          aplicado_en?: string
          lote?: string
        }
        Relationships: []
      }
      lotes_de_preguntas: {
        Row: {
          creado_en: string
          id: string
          semana: string
        }
        Insert: {
          creado_en?: string
          id?: string
          semana: string
        }
        Update: {
          creado_en?: string
          id?: string
          semana?: string
        }
        Relationships: []
      }
      materiales: {
        Row: {
          anio: number | null
          archivo_clave: string | null
          audio_url: string | null
          autor: string | null
          autor_id: string
          aviso_pacientes_revisado_en: string | null
          borrar_desde: string | null
          categoria_id: string | null
          confirmado_en: string | null
          corrida_desde: string | null
          corrida_id: string | null
          costo_confirmado_en: string | null
          costo_estimado_usd: number | null
          creado_en: string
          declaracion_sin_pacientes_en: string
          en_cola_desde: string
          enlace_normalizado: string | null
          estado: string
          etiquetas: string[]
          fuente_id: string | null
          huella: string | null
          id: string
          idioma_original: string | null
          leer_pantalla: boolean
          lote_id: string | null
          minutos_faltantes: Json | null
          motivo_fallo: string | null
          origen_url: string | null
          podcast: Json | null
          repetido_aceptado_en: string | null
          reprocesado_en: string | null
          rol: string
          subido_por: string
          texto_clave: string | null
          texto_pegado: string | null
          tipo: string
          titulo: string | null
        }
        Insert: {
          anio?: number | null
          archivo_clave?: string | null
          audio_url?: string | null
          autor?: string | null
          autor_id: string
          aviso_pacientes_revisado_en?: string | null
          borrar_desde?: string | null
          categoria_id?: string | null
          confirmado_en?: string | null
          corrida_desde?: string | null
          corrida_id?: string | null
          costo_confirmado_en?: string | null
          costo_estimado_usd?: number | null
          creado_en?: string
          declaracion_sin_pacientes_en: string
          en_cola_desde?: string
          enlace_normalizado?: string | null
          estado?: string
          etiquetas?: string[]
          fuente_id?: string | null
          huella?: string | null
          id?: string
          idioma_original?: string | null
          leer_pantalla?: boolean
          lote_id?: string | null
          minutos_faltantes?: Json | null
          motivo_fallo?: string | null
          origen_url?: string | null
          podcast?: Json | null
          repetido_aceptado_en?: string | null
          reprocesado_en?: string | null
          rol?: string
          subido_por?: string
          texto_clave?: string | null
          texto_pegado?: string | null
          tipo: string
          titulo?: string | null
        }
        Update: {
          anio?: number | null
          archivo_clave?: string | null
          audio_url?: string | null
          autor?: string | null
          autor_id?: string
          aviso_pacientes_revisado_en?: string | null
          borrar_desde?: string | null
          categoria_id?: string | null
          confirmado_en?: string | null
          corrida_desde?: string | null
          corrida_id?: string | null
          costo_confirmado_en?: string | null
          costo_estimado_usd?: number | null
          creado_en?: string
          declaracion_sin_pacientes_en?: string
          en_cola_desde?: string
          enlace_normalizado?: string | null
          estado?: string
          etiquetas?: string[]
          fuente_id?: string | null
          huella?: string | null
          id?: string
          idioma_original?: string | null
          leer_pantalla?: boolean
          lote_id?: string | null
          minutos_faltantes?: Json | null
          motivo_fallo?: string | null
          origen_url?: string | null
          podcast?: Json | null
          repetido_aceptado_en?: string | null
          reprocesado_en?: string | null
          rol?: string
          subido_por?: string
          texto_clave?: string | null
          texto_pegado?: string | null
          tipo?: string
          titulo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materiales_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["autor_id"]
          },
          {
            foreignKeyName: "materiales_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pilar_id"]
          },
          {
            foreignKeyName: "materiales_fuente_id_fkey"
            columns: ["fuente_id"]
            isOneToOne: false
            referencedRelation: "fuentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lotes"
            referencedColumns: ["id"]
          },
        ]
      }
      materiales_archivos: {
        Row: {
          archivo_clave: string
          huella: string | null
          material_id: string
          orden: number
        }
        Insert: {
          archivo_clave: string
          huella?: string | null
          material_id: string
          orden: number
        }
        Update: {
          archivo_clave?: string
          huella?: string | null
          material_id?: string
          orden?: number
        }
        Relationships: [
          {
            foreignKeyName: "materiales_archivos_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_archivos_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
        ]
      }
      metricas_cuenta: {
        Row: {
          dia: string
          leido_en: string
          toques_perfil: number
        }
        Insert: {
          dia: string
          leido_en?: string
          toques_perfil: number
        }
        Update: {
          dia?: string
          leido_en?: string
          toques_perfil?: number
        }
        Relationships: []
      }
      metricas_linkedin: {
        Row: {
          anotado_en: string
          anotado_por: string | null
          comentarios: number | null
          compartidos: number | null
          impresiones: number | null
          interacciones: number | null
          medido_en: string
          origen: string
          pieza_id: string
          reacciones: number | null
        }
        Insert: {
          anotado_en?: string
          anotado_por?: string | null
          comentarios?: number | null
          compartidos?: number | null
          impresiones?: number | null
          interacciones?: number | null
          medido_en: string
          origen: string
          pieza_id: string
          reacciones?: number | null
        }
        Update: {
          anotado_en?: string
          anotado_por?: string | null
          comentarios?: number | null
          compartidos?: number | null
          impresiones?: number | null
          interacciones?: number | null
          medido_en?: string
          origen?: string
          pieza_id?: string
          reacciones?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "metricas_linkedin_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metricas_linkedin_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      metricas_linkedin_cuenta: {
        Row: {
          anotado_en: string
          anotado_por: string | null
          origen: string
          seguidores: number
          semana: string
        }
        Insert: {
          anotado_en?: string
          anotado_por?: string | null
          origen: string
          seguidores: number
          semana: string
        }
        Update: {
          anotado_en?: string
          anotado_por?: string | null
          origen?: string
          seguidores?: number
          semana?: string
        }
        Relationships: []
      }
      metricas_reel: {
        Row: {
          alcance: number | null
          comentarios: number | null
          compartidos: number | null
          dia: string
          guardados: number | null
          leido_en: string
          pieza_id: string
          tiempo_promedio: number | null
        }
        Insert: {
          alcance?: number | null
          comentarios?: number | null
          compartidos?: number | null
          dia: string
          guardados?: number | null
          leido_en?: string
          pieza_id: string
          tiempo_promedio?: number | null
        }
        Update: {
          alcance?: number | null
          comentarios?: number | null
          compartidos?: number | null
          dia?: string
          guardados?: number | null
          leido_en?: string
          pieza_id?: string
          tiempo_promedio?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "metricas_reel_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metricas_reel_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      miembros: {
        Row: {
          creado_en: string
          rol: string
          user_id: string
        }
        Insert: {
          creado_en?: string
          rol: string
          user_id: string
        }
        Update: {
          creado_en?: string
          rol?: string
          user_id?: string
        }
        Relationships: []
      }
      motor_corridas: {
        Row: {
          costo_usd: number
          creada_en: string
          estado: string
          id: string
          motivo_fallo: string | null
          resumen: Json
          semana: string
          terminada_en: string | null
        }
        Insert: {
          costo_usd?: number
          creada_en?: string
          estado?: string
          id?: string
          motivo_fallo?: string | null
          resumen?: Json
          semana: string
          terminada_en?: string | null
        }
        Update: {
          costo_usd?: number
          creada_en?: string
          estado?: string
          id?: string
          motivo_fallo?: string | null
          resumen?: Json
          semana?: string
          terminada_en?: string | null
        }
        Relationships: []
      }
      opcion_afirmaciones: {
        Row: {
          afirmacion_id: string
          aporte: string
          opcion_id: string
        }
        Insert: {
          afirmacion_id: string
          aporte: string
          opcion_id: string
        }
        Update: {
          afirmacion_id?: string
          aporte?: string
          opcion_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "opcion_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opcion_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "opcion_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "opcion_afirmaciones_opcion_id_fkey"
            columns: ["opcion_id"]
            isOneToOne: false
            referencedRelation: "opciones_taller"
            referencedColumns: ["id"]
          },
        ]
      }
      opciones_taller: {
        Row: {
          advertencias: string[]
          desarrollo: string
          enfoque: string
          formato: string | null
          gancho: string
          id: string
          idea_id: string | null
          motivo_descarte: string | null
          motivo_rechazo: string | null
          nivel_evidencia: string | null
          orden: number
          pilar: string | null
          reaccion: string | null
          reaccionada_en: string | null
          red: string | null
          ronda_id: string
          visible: boolean
        }
        Insert: {
          advertencias?: string[]
          desarrollo: string
          enfoque: string
          formato?: string | null
          gancho: string
          id?: string
          idea_id?: string | null
          motivo_descarte?: string | null
          motivo_rechazo?: string | null
          nivel_evidencia?: string | null
          orden: number
          pilar?: string | null
          reaccion?: string | null
          reaccionada_en?: string | null
          red?: string | null
          ronda_id: string
          visible: boolean
        }
        Update: {
          advertencias?: string[]
          desarrollo?: string
          enfoque?: string
          formato?: string | null
          gancho?: string
          id?: string
          idea_id?: string | null
          motivo_descarte?: string | null
          motivo_rechazo?: string | null
          nivel_evidencia?: string | null
          orden?: number
          pilar?: string | null
          reaccion?: string | null
          reaccionada_en?: string | null
          red?: string | null
          ronda_id?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "opciones_taller_idea_id_fkey"
            columns: ["idea_id"]
            isOneToOne: false
            referencedRelation: "ideas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opciones_taller_pilar_fkey"
            columns: ["pilar"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "opciones_taller_ronda_id_fkey"
            columns: ["ronda_id"]
            isOneToOne: false
            referencedRelation: "rondas_taller"
            referencedColumns: ["id"]
          },
        ]
      }
      pausas_de_proveedor: {
        Row: {
          avisada_en: string | null
          aviso_reclamado_en: string | null
          cerrada_en: string | null
          desde: string
          detalle: string
          id: string
          motivo: string
          proveedor: string
        }
        Insert: {
          avisada_en?: string | null
          aviso_reclamado_en?: string | null
          cerrada_en?: string | null
          desde?: string
          detalle: string
          id?: string
          motivo: string
          proveedor: string
        }
        Update: {
          avisada_en?: string | null
          aviso_reclamado_en?: string | null
          cerrada_en?: string | null
          desde?: string
          detalle?: string
          id?: string
          motivo?: string
          proveedor?: string
        }
        Relationships: []
      }
      piezas: {
        Row: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        Insert: {
          actualizada_en?: string
          archivos_borrados_en?: string | null
          audio_id?: string | null
          avatar_id?: string | null
          cambios_de_texto?: number
          contenedor_clave?: string | null
          contenedor_id?: string | null
          creada_en?: string
          destinos?: string[]
          estado?: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error?:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion?: string | null
          guion?: string | null
          id?: string
          idea_id?: string | null
          intento?: number
          media_id?: string | null
          pedido_de_cambio?: string | null
          permalink?: string | null
          publicacion_enviada_en?: string | null
          publicacion_reclamada_hasta?: string | null
          puerta1_en?: string | null
          puerta1_formula?: number | null
          puerta1_hash?: string | null
          puerta1_por?: string | null
          puerta2_carrusel_id?: string | null
          puerta2_en?: string | null
          puerta2_formula?: number | null
          puerta2_hash_texto?: string | null
          puerta2_por?: string | null
          puerta2_publicar_en?: string | null
          puerta2_video_id?: string | null
          render_id?: string | null
          respaldo?: Json | null
          revision?: Json
          texto?: string | null
          texto_linkedin?: string | null
          tipo?: string
          titulo: string
          version?: number
          video_id?: string | null
        }
        Update: {
          actualizada_en?: string
          archivos_borrados_en?: string | null
          audio_id?: string | null
          avatar_id?: string | null
          cambios_de_texto?: number
          contenedor_clave?: string | null
          contenedor_id?: string | null
          creada_en?: string
          destinos?: string[]
          estado?: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error?:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion?: string | null
          guion?: string | null
          id?: string
          idea_id?: string | null
          intento?: number
          media_id?: string | null
          pedido_de_cambio?: string | null
          permalink?: string | null
          publicacion_enviada_en?: string | null
          publicacion_reclamada_hasta?: string | null
          puerta1_en?: string | null
          puerta1_formula?: number | null
          puerta1_hash?: string | null
          puerta1_por?: string | null
          puerta2_carrusel_id?: string | null
          puerta2_en?: string | null
          puerta2_formula?: number | null
          puerta2_hash_texto?: string | null
          puerta2_por?: string | null
          puerta2_publicar_en?: string | null
          puerta2_video_id?: string | null
          render_id?: string | null
          respaldo?: Json | null
          revision?: Json
          texto?: string | null
          texto_linkedin?: string | null
          tipo?: string
          titulo?: string
          version?: number
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "piezas_idea_id_fkey"
            columns: ["idea_id"]
            isOneToOne: false
            referencedRelation: "ideas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "puerta2_carrusel_de_la_pieza"
            columns: ["puerta2_carrusel_id", "id"]
            isOneToOne: false
            referencedRelation: "carruseles"
            referencedColumns: ["id", "pieza_id"]
          },
        ]
      }
      pilar_angulos: {
        Row: {
          descripcion: string
          es_capa: boolean
          id: string
          minimo: number | null
          nombre: string
          orden: number
          pilar_id: string
          red: string | null
          slug: string
        }
        Insert: {
          descripcion: string
          es_capa?: boolean
          id?: string
          minimo?: number | null
          nombre: string
          orden: number
          pilar_id: string
          red?: string | null
          slug: string
        }
        Update: {
          descripcion?: string
          es_capa?: boolean
          id?: string
          minimo?: number | null
          nombre?: string
          orden?: number
          pilar_id?: string
          red?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "pilar_angulos_pilar"
            columns: ["pilar_id", "red", "es_capa"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id", "red", "es_capa"]
          },
        ]
      }
      pilar_pesos: {
        Row: {
          desde: string
          es_capa: boolean
          peso: number
          pilar_id: string
          red: string | null
        }
        Insert: {
          desde: string
          es_capa?: boolean
          peso: number
          pilar_id: string
          red?: string | null
        }
        Update: {
          desde?: string
          es_capa?: boolean
          peso?: number
          pilar_id?: string
          red?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pilar_pesos_pilar"
            columns: ["pilar_id", "red", "es_capa"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id", "red", "es_capa"]
          },
        ]
      }
      pruebas_de_modelo: {
        Row: {
          aplicada_en: string | null
          creada_en: string
          estado: string
          id: string
          informe: Json
          modelo: string
          revertida_en: string | null
          umbrales: Json
          version_anterior: number | null
        }
        Insert: {
          aplicada_en?: string | null
          creada_en?: string
          estado?: string
          id?: string
          informe: Json
          modelo: string
          revertida_en?: string | null
          umbrales: Json
          version_anterior?: number | null
        }
        Update: {
          aplicada_en?: string | null
          creada_en?: string
          estado?: string
          id?: string
          informe?: Json
          modelo?: string
          revertida_en?: string | null
          umbrales?: Json
          version_anterior?: number | null
        }
        Relationships: []
      }
      publicaciones: {
        Row: {
          destino: string
          documento_urn: string | null
          enlace: string | null
          enviado_en: string | null
          estado: string
          explicacion: string | null
          hash_enviado: string | null
          intentos: number
          marcado_en: string | null
          marcado_por: string | null
          pieza_id: string
          post_urn: string | null
          ultimo_error: string | null
          video_urn: string | null
        }
        Insert: {
          destino: string
          documento_urn?: string | null
          enlace?: string | null
          enviado_en?: string | null
          estado: string
          explicacion?: string | null
          hash_enviado?: string | null
          intentos?: number
          marcado_en?: string | null
          marcado_por?: string | null
          pieza_id: string
          post_urn?: string | null
          ultimo_error?: string | null
          video_urn?: string | null
        }
        Update: {
          destino?: string
          documento_urn?: string | null
          enlace?: string | null
          enviado_en?: string | null
          estado?: string
          explicacion?: string | null
          hash_enviado?: string | null
          intentos?: number
          marcado_en?: string | null
          marcado_por?: string | null
          pieza_id?: string
          post_urn?: string | null
          ultimo_error?: string | null
          video_urn?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "publicaciones_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "publicaciones_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      registro_de_borrados: {
        Row: {
          borrado_en: string
          cantidad: number
          id: string
          regla: string
        }
        Insert: {
          borrado_en?: string
          cantidad: number
          id?: string
          regla: string
        }
        Update: {
          borrado_en?: string
          cantidad?: number
          id?: string
          regla?: string
        }
        Relationships: []
      }
      revisiones_de_inventario: {
        Row: {
          id: string
          revisado_en: string
          revisado_por: string | null
        }
        Insert: {
          id?: string
          revisado_en?: string
          revisado_por?: string | null
        }
        Update: {
          id?: string
          revisado_en?: string
          revisado_por?: string | null
        }
        Relationships: []
      }
      rondas_taller: {
        Row: {
          combinacion_id: string
          costo_usd: number | null
          estado: string
          id: string
          intento: number
          motivo_fallo: string | null
          numero: number
          pedida_en: string
          terminada_en: string | null
          tomada_en: string | null
        }
        Insert: {
          combinacion_id: string
          costo_usd?: number | null
          estado?: string
          id?: string
          intento?: number
          motivo_fallo?: string | null
          numero: number
          pedida_en?: string
          terminada_en?: string | null
          tomada_en?: string | null
        }
        Update: {
          combinacion_id?: string
          costo_usd?: number | null
          estado?: string
          id?: string
          intento?: number
          motivo_fallo?: string | null
          numero?: number
          pedida_en?: string
          terminada_en?: string | null
          tomada_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rondas_taller_combinacion_id_fkey"
            columns: ["combinacion_id"]
            isOneToOne: false
            referencedRelation: "combinaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      suscripciones_push: {
        Row: {
          auth: string
          creada_en: string
          endpoint: string
          fallos: number
          id: string
          p256dh: string
          ultimo_ok_en: string | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          creada_en?: string
          endpoint: string
          fallos?: number
          id?: string
          p256dh: string
          ultimo_ok_en?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Update: {
          auth?: string
          creada_en?: string
          endpoint?: string
          fallos?: number
          id?: string
          p256dh?: string
          ultimo_ok_en?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      taller_sugerencias: {
        Row: {
          creada_en: string
          estado: string
          exploracion: boolean
          id: string
          origen: string
          puntaje: number
          razon: string
          semana: string
          temas: string[]
        }
        Insert: {
          creada_en?: string
          estado?: string
          exploracion?: boolean
          id?: string
          origen?: string
          puntaje?: number
          razon: string
          semana: string
          temas: string[]
        }
        Update: {
          creada_en?: string
          estado?: string
          exploracion?: boolean
          id?: string
          origen?: string
          puntaje?: number
          razon?: string
          semana?: string
          temas?: string[]
        }
        Relationships: []
      }
      tema_anclas: {
        Row: {
          anclada_en: string
          red: string
          tema_id: string
        }
        Insert: {
          anclada_en?: string
          red: string
          tema_id: string
        }
        Update: {
          anclada_en?: string
          red?: string
          tema_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tema_anclas_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tema_anclas_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      tema_calificaciones: {
        Row: {
          creada_en: string
          fusion_id: string | null
          id: string
          nivel: string
          nivel_adivinado: string | null
          origen: string
          red: string
          tema_id: string
        }
        Insert: {
          creada_en?: string
          fusion_id?: string | null
          id?: string
          nivel: string
          nivel_adivinado?: string | null
          origen: string
          red: string
          tema_id: string
        }
        Update: {
          creada_en?: string
          fusion_id?: string | null
          id?: string
          nivel?: string
          nivel_adivinado?: string | null
          origen?: string
          red?: string
          tema_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tema_calificaciones_fusion_id_fkey"
            columns: ["fusion_id"]
            isOneToOne: false
            referencedRelation: "fusiones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tema_calificaciones_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tema_calificaciones_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      tema_pilares: {
        Row: {
          creado_en: string
          es_capa: boolean
          fuerza: string | null
          lote: string | null
          origen: string
          pilar_id: string
          red: string
          tema_id: string
        }
        Insert: {
          creado_en?: string
          es_capa: boolean
          fuerza?: string | null
          lote?: string | null
          origen: string
          pilar_id: string
          red: string
          tema_id: string
        }
        Update: {
          creado_en?: string
          es_capa?: boolean
          fuerza?: string | null
          lote?: string | null
          origen?: string
          pilar_id?: string
          red?: string
          tema_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tema_pilares_pilar"
            columns: ["pilar_id", "red", "es_capa"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id", "red", "es_capa"]
          },
          {
            foreignKeyName: "tema_pilares_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tema_pilares_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      temas: {
        Row: {
          actualizado_en: string
          alias: string[]
          categoria_id: string | null
          centroide: string
          creado_en: string
          descripcion: string | null
          fusionado_en: string | null
          id: string
          modelo_centroide: string
          nombre: string
          nombre_normalizado: string | null
          palabras: unknown
        }
        Insert: {
          actualizado_en?: string
          alias?: string[]
          categoria_id?: string | null
          centroide: string
          creado_en?: string
          descripcion?: string | null
          fusionado_en?: string | null
          id?: string
          modelo_centroide: string
          nombre: string
          nombre_normalizado?: string | null
          palabras?: unknown
        }
        Update: {
          actualizado_en?: string
          alias?: string[]
          categoria_id?: string | null
          centroide?: string
          creado_en?: string
          descripcion?: string | null
          fusionado_en?: string | null
          id?: string
          modelo_centroide?: string
          nombre?: string
          nombre_normalizado?: string | null
          palabras?: unknown
        }
        Relationships: [
          {
            foreignKeyName: "temas_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pilar_id"]
          },
          {
            foreignKeyName: "temas_fusionado_en_fkey"
            columns: ["fusionado_en"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_fusionado_en_fkey"
            columns: ["fusionado_en"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      temas_fusion_rechazada: {
        Row: {
          afirmaciones_a: number | null
          afirmaciones_b: number | null
          modelo: string | null
          origen: string
          razon: string | null
          rechazada_en: string
          tema_a: string
          tema_b: string
        }
        Insert: {
          afirmaciones_a?: number | null
          afirmaciones_b?: number | null
          modelo?: string | null
          origen?: string
          razon?: string | null
          rechazada_en?: string
          tema_a: string
          tema_b: string
        }
        Update: {
          afirmaciones_a?: number | null
          afirmaciones_b?: number | null
          modelo?: string | null
          origen?: string
          razon?: string | null
          rechazada_en?: string
          tema_a?: string
          tema_b?: string
        }
        Relationships: [
          {
            foreignKeyName: "temas_fusion_rechazada_tema_a_fkey"
            columns: ["tema_a"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_fusion_rechazada_tema_a_fkey"
            columns: ["tema_a"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_fusion_rechazada_tema_b_fkey"
            columns: ["tema_b"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_fusion_rechazada_tema_b_fkey"
            columns: ["tema_b"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      temas_subtemas: {
        Row: {
          creada_en: string
          origen: string
          padre_id: string
          tema_id: string
        }
        Insert: {
          creada_en?: string
          origen: string
          padre_id: string
          tema_id: string
        }
        Update: {
          creada_en?: string
          origen?: string
          padre_id?: string
          tema_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "temas_subtemas_padre_id_fkey"
            columns: ["padre_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_subtemas_padre_id_fkey"
            columns: ["padre_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_subtemas_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_subtemas_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      teoria_afirmaciones: {
        Row: {
          afirmacion_id: string
          aporte: string
          teoria_id: string
        }
        Insert: {
          afirmacion_id: string
          aporte: string
          teoria_id: string
        }
        Update: {
          afirmacion_id?: string
          aporte?: string
          teoria_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teoria_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "afirmaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teoria_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "teoria_afirmaciones_afirmacion_id_fkey"
            columns: ["afirmacion_id"]
            isOneToOne: false
            referencedRelation: "pilares_provisorios"
            referencedColumns: ["afirmacion_id"]
          },
          {
            foreignKeyName: "teoria_afirmaciones_teoria_id_fkey"
            columns: ["teoria_id"]
            isOneToOne: false
            referencedRelation: "teorias"
            referencedColumns: ["id"]
          },
        ]
      }
      teoria_fuentes: {
        Row: {
          material_id: string
          teoria_id: string
        }
        Insert: {
          material_id: string
          teoria_id: string
        }
        Update: {
          material_id?: string
          teoria_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teoria_fuentes_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teoria_fuentes_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teoria_fuentes_teoria_id_fkey"
            columns: ["teoria_id"]
            isOneToOne: false
            referencedRelation: "teorias"
            referencedColumns: ["id"]
          },
        ]
      }
      teorias: {
        Row: {
          advertencias: Json
          argumentos: Json | null
          categoria_id: string | null
          componentes: Json | null
          contradicciones: Json | null
          creada_en: string
          creada_por: string | null
          editada_en: string | null
          estado: string
          id: string
          motivo_codigo: string | null
          motivo_fallo: string | null
          nivel_evidencia: string | null
          origen: string
          por_que: string | null
          puntaje: number | null
          semana: string | null
          sintetizando_desde: string
          temas: string[]
          tesis: string | null
          titulo: string | null
        }
        Insert: {
          advertencias?: Json
          argumentos?: Json | null
          categoria_id?: string | null
          componentes?: Json | null
          contradicciones?: Json | null
          creada_en?: string
          creada_por?: string | null
          editada_en?: string | null
          estado?: string
          id?: string
          motivo_codigo?: string | null
          motivo_fallo?: string | null
          nivel_evidencia?: string | null
          origen?: string
          por_que?: string | null
          puntaje?: number | null
          semana?: string | null
          sintetizando_desde?: string
          temas?: string[]
          tesis?: string | null
          titulo?: string | null
        }
        Update: {
          advertencias?: Json
          argumentos?: Json | null
          categoria_id?: string | null
          componentes?: Json | null
          contradicciones?: Json | null
          creada_en?: string
          creada_por?: string | null
          editada_en?: string | null
          estado?: string
          id?: string
          motivo_codigo?: string | null
          motivo_fallo?: string | null
          nivel_evidencia?: string | null
          origen?: string
          por_que?: string | null
          puntaje?: number | null
          semana?: string | null
          sintetizando_desde?: string
          temas?: string[]
          tesis?: string | null
          titulo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teorias_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teorias_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pilar_id"]
          },
        ]
      }
      transparencia_versiones: {
        Row: {
          creada_en: string
          creada_por: string | null
          id: string
          motivo: string
          propuesta: boolean
          texto: string
          version: number
          vigente: boolean
        }
        Insert: {
          creada_en?: string
          creada_por?: string | null
          id?: string
          motivo: string
          propuesta?: boolean
          texto: string
          version: number
          vigente?: boolean
        }
        Update: {
          creada_en?: string
          creada_por?: string | null
          id?: string
          motivo?: string
          propuesta?: boolean
          texto?: string
          version?: number
          vigente?: boolean
        }
        Relationships: []
      }
      versiones_de_vocabulario: {
        Row: {
          aprobada_en: string | null
          aprobada_por: string | null
          cambios: Json
          creada_en: string
          estado: string
          id: number
          lista: string
          motivo: string
          nombre: string
          red: string
          revision: number
          valores: Json
        }
        Insert: {
          aprobada_en?: string | null
          aprobada_por?: string | null
          cambios?: Json
          creada_en?: string
          estado?: string
          id?: never
          lista: string
          motivo: string
          nombre: string
          red: string
          revision?: number
          valores: Json
        }
        Update: {
          aprobada_en?: string | null
          aprobada_por?: string | null
          cambios?: Json
          creada_en?: string
          estado?: string
          id?: never
          lista?: string
          motivo?: string
          nombre?: string
          red?: string
          revision?: number
          valores?: Json
        }
        Relationships: []
      }
      vinculos: {
        Row: {
          cita_a: string | null
          cita_b: string | null
          creado_en: string
          decidido_en: string | null
          decidido_por: string | null
          estado: string
          material_a: string
          material_b: string
          razon: string | null
          relevancia: number
          tipo: string
        }
        Insert: {
          cita_a?: string | null
          cita_b?: string | null
          creado_en?: string
          decidido_en?: string | null
          decidido_por?: string | null
          estado?: string
          material_a: string
          material_b: string
          razon?: string | null
          relevancia: number
          tipo: string
        }
        Update: {
          cita_a?: string | null
          cita_b?: string | null
          creado_en?: string
          decidido_en?: string | null
          decidido_por?: string | null
          estado?: string
          material_a?: string
          material_b?: string
          razon?: string | null
          relevancia?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "vinculos_material_a_fkey"
            columns: ["material_a"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vinculos_material_a_fkey"
            columns: ["material_a"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vinculos_material_b_fkey"
            columns: ["material_b"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vinculos_material_b_fkey"
            columns: ["material_b"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
        ]
      }
      visitas_clic: {
        Row: {
          dia: string
          enlace: string
          visitante: string
        }
        Insert: {
          dia: string
          enlace: string
          visitante: string
        }
        Update: {
          dia?: string
          enlace?: string
          visitante?: string
        }
        Relationships: []
      }
      voces: {
        Row: {
          afirmaciones: number
          autor_id: string | null
          certeza: string
          confirmada_en: string | null
          creada_en: string
          estado: string
          etiqueta: string
          frase: string | null
          frase_segundo: number | null
          id: string
          ideas_descartadas: boolean
          material_id: string
          nombre_de_claude: boolean
          nombre_propuesto: string
          orden: number
          origen_del_nombre: string | null
          primer_segundo: number | null
          rol: string
        }
        Insert: {
          afirmaciones?: number
          autor_id?: string | null
          certeza: string
          confirmada_en?: string | null
          creada_en?: string
          estado: string
          etiqueta: string
          frase?: string | null
          frase_segundo?: number | null
          id?: string
          ideas_descartadas?: boolean
          material_id: string
          nombre_de_claude?: boolean
          nombre_propuesto: string
          orden?: number
          origen_del_nombre?: string | null
          primer_segundo?: number | null
          rol: string
        }
        Update: {
          afirmaciones?: number
          autor_id?: string | null
          certeza?: string
          confirmada_en?: string | null
          creada_en?: string
          estado?: string
          etiqueta?: string
          frase?: string | null
          frase_segundo?: number | null
          id?: string
          ideas_descartadas?: boolean
          material_id?: string
          nombre_de_claude?: boolean
          nombre_propuesto?: string
          orden?: number
          origen_del_nombre?: string | null
          primer_segundo?: number | null
          rol?: string
        }
        Relationships: [
          {
            foreignKeyName: "voces_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voces_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voces_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["autor_id"]
          },
          {
            foreignKeyName: "voces_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voces_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      autores_visibles: {
        Row: {
          alias: string[] | null
          borrar_desde: string | null
          creado_en: string | null
          creado_por: string | null
          credencial: string | null
          id: string | null
          nombre: string | null
          nombre_normalizado: string | null
          tipo: string | null
        }
        Insert: {
          alias?: string[] | null
          borrar_desde?: string | null
          creado_en?: string | null
          creado_por?: string | null
          credencial?: string | null
          id?: string | null
          nombre?: string | null
          nombre_normalizado?: string | null
          tipo?: string | null
        }
        Update: {
          alias?: string[] | null
          borrar_desde?: string | null
          creado_en?: string | null
          creado_por?: string | null
          credencial?: string | null
          id?: string | null
          nombre?: string | null
          nombre_normalizado?: string | null
          tipo?: string | null
        }
        Relationships: []
      }
      biblioteca_de_ganchos: {
        Row: {
          afirmacion_id: string | null
          autor_id: string | null
          autor_nombre: string | null
          certeza: string | null
          clasificado: boolean | null
          creado_en: string | null
          favorito: boolean | null
          frase_exacta: string | null
          frase_sin_gancho: string | null
          material_id: string | null
          material_titulo: string | null
          pilares: Json | null
          tema_id: string | null
          tema_nombre: string | null
          tipo: string | null
          ubicacion: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "afirmaciones_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "afirmaciones_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      materiales_visibles: {
        Row: {
          anio: number | null
          archivo_clave: string | null
          autor: string | null
          autor_id: string | null
          borrar_desde: string | null
          categoria_id: string | null
          corrida_desde: string | null
          corrida_id: string | null
          costo_confirmado_en: string | null
          costo_estimado_usd: number | null
          creado_en: string | null
          declaracion_sin_pacientes_en: string | null
          estado: string | null
          etiquetas: string[] | null
          id: string | null
          idioma_original: string | null
          motivo_fallo: string | null
          origen_url: string | null
          rol: string | null
          subido_por: string | null
          texto_clave: string | null
          texto_pegado: string | null
          tipo: string | null
          titulo: string | null
        }
        Insert: {
          anio?: number | null
          archivo_clave?: string | null
          autor?: string | null
          autor_id?: string | null
          borrar_desde?: string | null
          categoria_id?: string | null
          corrida_desde?: string | null
          corrida_id?: string | null
          costo_confirmado_en?: string | null
          costo_estimado_usd?: number | null
          creado_en?: string | null
          declaracion_sin_pacientes_en?: string | null
          estado?: string | null
          etiquetas?: string[] | null
          id?: string | null
          idioma_original?: string | null
          motivo_fallo?: string | null
          origen_url?: string | null
          rol?: string | null
          subido_por?: string | null
          texto_clave?: string | null
          texto_pegado?: string | null
          tipo?: string | null
          titulo?: string | null
        }
        Update: {
          anio?: number | null
          archivo_clave?: string | null
          autor?: string | null
          autor_id?: string | null
          borrar_desde?: string | null
          categoria_id?: string | null
          corrida_desde?: string | null
          corrida_id?: string | null
          costo_confirmado_en?: string | null
          costo_estimado_usd?: number | null
          creado_en?: string | null
          declaracion_sin_pacientes_en?: string | null
          estado?: string | null
          etiquetas?: string[] | null
          id?: string | null
          idioma_original?: string | null
          motivo_fallo?: string | null
          origen_url?: string | null
          rol?: string | null
          subido_por?: string | null
          texto_clave?: string | null
          texto_pegado?: string | null
          tipo?: string | null
          titulo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materiales_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "autores_visibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "biblioteca_de_ganchos"
            referencedColumns: ["autor_id"]
          },
          {
            foreignKeyName: "materiales_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pilar_id"]
          },
        ]
      }
      metricas_linkedin_ultima: {
        Row: {
          comentarios: number | null
          compartidos: number | null
          impresiones: number | null
          interacciones: number | null
          medido_en: string | null
          origen: string | null
          pieza_id: string | null
          reacciones: number | null
        }
        Relationships: [
          {
            foreignKeyName: "metricas_linkedin_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metricas_linkedin_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      metricas_reel_ultima: {
        Row: {
          alcance: number | null
          comentarios: number | null
          compartidos: number | null
          dia: string | null
          guardados: number | null
          pieza_id: string | null
          tiempo_promedio: number | null
        }
        Relationships: [
          {
            foreignKeyName: "metricas_reel_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metricas_reel_pieza_id_fkey"
            columns: ["pieza_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pieza_id"]
          },
        ]
      }
      piezas_con_angulo: {
        Row: {
          angulo_id: string | null
          pieza_id: string | null
          pilar_id: string | null
          publicada_en: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ideas_angulo_id_fkey"
            columns: ["angulo_id"]
            isOneToOne: false
            referencedRelation: "pilar_angulos"
            referencedColumns: ["id"]
          },
        ]
      }
      pilares_provisorios: {
        Row: {
          afirmacion_id: string | null
          nombre: string | null
          orden: number | null
          parecido: number | null
          pilar_id: string | null
          principal: boolean | null
          red: string | null
        }
        Relationships: []
      }
      tema_interes_adivinado: {
        Row: {
          motivo: string | null
          nivel: string | null
          red: string | null
          seguridad: number | null
          tema_id: string | null
          territorio_nuevo: boolean | null
          vecinos: string[] | null
        }
        Relationships: []
      }
      tema_interes_vigente: {
        Row: {
          creada_en: string | null
          id: string | null
          nivel: string | null
          red: string | null
          tema_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tema_calificaciones_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tema_calificaciones_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "temas_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      temas_resumen: {
        Row: {
          actualizado_en: string | null
          afirmaciones: number | null
          alias: string[] | null
          autores: number | null
          categoria_id: string | null
          creado_en: string | null
          cubierto_por_coni: boolean | null
          descripcion: string | null
          evidencia: Json | null
          id: string | null
          nombre: string | null
          ultima_afirmacion: string | null
        }
        Relationships: [
          {
            foreignKeyName: "temas_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temas_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "piezas_con_angulo"
            referencedColumns: ["pilar_id"]
          },
        ]
      }
      temas_tratados: {
        Row: {
          red: string | null
          tema_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      abrir_pausa_de_proveedor: {
        Args: { p_detalle: string; p_motivo: string; p_proveedor: string }
        Returns: {
          avisar: boolean
          nueva: boolean
          pausa_id: string
        }[]
      }
      aciertos_del_mes: {
        Args: { p_mes: string; p_red: string }
        Returns: {
          aciertos: number
          total: number
        }[]
      }
      adivinar_interes: {
        Args: { p_red: string; p_tema?: string }
        Returns: {
          motivo: string
          nivel: string
          seguridad: number
          tema_id: string
          territorio_nuevo: boolean
          vecinos: string[]
        }[]
      }
      afirmaciones_sin_huella: {
        Args: { p_destino: string; p_prueba: string }
        Returns: {
          id: string
          texto: string
        }[]
      }
      afirmaciones_vivas: { Args: { p_tema: string }; Returns: number }
      anclar_tema: {
        Args: { p_red: string; p_tema: string }
        Returns: undefined
      }
      anotar_numeros_linkedin: {
        Args: {
          p_medido_en: string
          p_posts: Json
          p_seguidores?: number
          p_semana: string
        }
        Returns: undefined
      }
      anotar_termino: {
        Args: { p_modelo: string; p_texto: string; p_vector: string }
        Returns: undefined
      }
      aplicar_atribucion: {
        Args: { p_decisiones: Json; p_material: string }
        Returns: string[]
      }
      aplicar_lote_de_pilares: {
        Args: { p_filas: Json; p_lote: string }
        Returns: Json
      }
      aplicar_prueba_de_modelo: { Args: { p_prueba: string }; Returns: Json }
      aplicar_traduccion: {
        Args: { p_afirmacion: string; p_gancho: Json; p_marcas: Json }
        Returns: boolean
      }
      aprobar_borrador_de_pilar: {
        Args: { p_borrador: string; p_pesos: Json }
        Returns: string
      }
      archivar_ideas_de_pilares_retirados: { Args: never; Returns: number }
      archivar_ideas_del_motor: { Args: { p_semanas: number }; Returns: number }
      asignar_fuente: {
        Args: { p_fuente?: string; p_material: string }
        Returns: undefined
      }
      asignar_otro: {
        Args: { p_marcas: string[]; p_valor: string }
        Returns: number
      }
      asignar_temas_provisorios: { Args: { p_umbral: number }; Returns: Json }
      autor_de_nombre: {
        Args: { p_nombre: string }
        Returns: {
          borrado: boolean
          id: string
          nombre: string
          tipo: string
        }[]
      }
      base_de_adivinanza: {
        Args: { p_red: string }
        Returns: {
          centroide: string
          id: string
          nivel: string
          nombre: string
        }[]
      }
      borrar_autor: { Args: { p_id: string }; Returns: undefined }
      borrar_autores_sueltos_de_atribucion: { Args: never; Returns: number }
      borrar_lo_marcado: { Args: { p_antes: string }; Returns: string[] }
      buscar_ideas: {
        Args: {
          p_filtros?: Json
          p_texto: string
          p_vector?: string
          p_ver_ocultas?: boolean
        }
        Returns: {
          afirmacion_id: string
          autor_nombre: string
          evidencia: string
          material_id: string
          material_titulo: string
          oculta: boolean
          puesto_palabras: number
          puesto_significado: number
          puntaje_rrf: number
          similitud: number
          tema_id: string
          tema_nombre: string
          texto: string
          tipo: string
          via: string
        }[]
      }
      buscar_repetidos: {
        Args: { p_enlaces: string[]; p_huellas: string[] }
        Returns: Json
      }
      calibracion_de_territorio: {
        Args: never
        Returns: {
          corte: number
          modelo: string
        }[]
      }
      calificacion_actual: {
        Args: { p_red: string; p_tema: string }
        Returns: {
          creada_en: string
          fusion_id: string | null
          id: string
          nivel: string
          nivel_adivinado: string | null
          origen: string
          red: string
          tema_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tema_calificaciones"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      calificados_para_adivinar: { Args: { p_red: string }; Returns: number }
      calificar_tema: {
        Args: {
          p_nivel: string
          p_origen?: string
          p_red: string
          p_tema: string
        }
        Returns: undefined
      }
      cambiar_diseno_de_carrusel: {
        Args: {
          p_diseno: Json
          p_laminas: Json
          p_pieza: string
          p_version: number
        }
        Returns: {
          armado_empezo_en: string | null
          armado_pedido_en: string | null
          creado_en: string
          diseno: Json
          estado: string
          hash_texto: string
          id: string
          laminas: Json
          origen: string
          pdf_clave: string | null
          pedido: string | null
          pieza_id: string
          png_claves: string[]
          texto_post: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "carruseles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cambiar_perilla_del_buscador: {
        Args: { p_valor: number }
        Returns: undefined
      }
      cambiar_pilares_de_tema: {
        Args: { p_filas: Json; p_tema: string }
        Returns: undefined
      }
      cambiar_ritmo_de_interes: {
        Args: { p_meses: number; p_red: string }
        Returns: undefined
      }
      cancelar_lote: { Args: { p_lote: string }; Returns: number }
      cerrar_pausa_de_proveedor: { Args: { p_id: string }; Returns: boolean }
      cerrar_subida_de_lote: {
        Args: { p_lote: string; p_sin_subir: number }
        Returns: undefined
      }
      conectar_instagram: {
        Args: { p_cuenta: string; p_expira_en: string; p_token: string }
        Returns: undefined
      }
      conectar_linkedin: {
        Args: {
          p_expira_en: string
          p_miembro: string
          p_nombre: string
          p_token: string
        }
        Returns: undefined
      }
      conexiones_nuevas: {
        Args: {
          p_filtros?: Json
          p_haz?: number
          p_vector: string
          p_ver_ocultas?: boolean
        }
        Returns: {
          afirmacion_id: string
          autor_nombre: string
          evidencia: string
          material_id: string
          material_titulo: string
          novedad: number
          oculta: boolean
          otro_autor: boolean
          otro_pilar: boolean
          pertinencia: number
          salto1: number
          salto2: number
          solida: boolean
          tema_id: string
          tema_nombre: string
          tema_puente_id: string
          tema_puente_nombre: string
          texto: string
          tipo: string
        }[]
      }
      confirmar_costo_material: { Args: { p_id: string }; Returns: undefined }
      confirmar_etiqueta: {
        Args: {
          p_afirmacion: string
          p_campo: string
          p_marca_id?: string
          p_red: string
        }
        Returns: undefined
      }
      confirmar_gasto: {
        Args: { p_clave: string; p_real: number }
        Returns: {
          clave: string
          creado_en: string
          estado: string
          estimado_usd: number
          id: number
          lote_id: string | null
          mes: string
          paso: string
          pieza_id: string | null
          proveedor: string
          real_usd: number | null
          reservado_por: string | null
          sin_cobro: boolean
        }
        SetofOptions: {
          from: "*"
          to: "gastos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      confirmar_interes: {
        Args: { p_red: string; p_tema: string }
        Returns: undefined
      }
      confirmar_otros: { Args: { p_marcas: string[] }; Returns: number }
      confirmar_voz: {
        Args: { p_autor?: string; p_rol?: string; p_voz: string }
        Returns: undefined
      }
      contar_afirmaciones_de_voces: {
        Args: { p_material: string }
        Returns: undefined
      }
      corregir_etiqueta: {
        Args: {
          p_afirmacion: string
          p_campo: string
          p_frase?: string
          p_marca_id?: string
          p_por_que?: string
          p_red: string
          p_valor: string
        }
        Returns: undefined
      }
      crear_autor: {
        Args: { p_credencial: string; p_nombre: string; p_tipo: string }
        Returns: string
      }
      crear_categoria: { Args: { p_nombre: string }; Returns: string }
      crear_fuente: {
        Args: {
          p_anio?: number
          p_enlace?: string
          p_nombre: string
          p_organizador?: string
        }
        Returns: string
      }
      crear_lote: {
        Args: {
          p_archivos: number
          p_autor: string
          p_declaracion: boolean
          p_desglose: Json
          p_fuente?: string
          p_max: number
          p_min: number
          p_repetidos: number
          p_rol: string
        }
        Returns: string
      }
      decidir_fusion: {
        Args: { p_fusion: string; p_veredicto: string }
        Returns: undefined
      }
      descartar_borrador_de_lista: {
        Args: { p_lista: string; p_red: string; p_revision?: number }
        Returns: undefined
      }
      descartar_idea: {
        Args: { p_id: string; p_motivo: string }
        Returns: undefined
      }
      descartar_ideas: {
        Args: { p_ids: string[]; p_motivo: string }
        Returns: undefined
      }
      descartar_sugerencia: { Args: { p_id: string }; Returns: undefined }
      desconectar_linkedin: { Args: never; Returns: undefined }
      deshacer_cancelacion_de_lote: {
        Args: { p_lote: string }
        Returns: undefined
      }
      deshacer_fusion: { Args: { p_fusion: string }; Returns: undefined }
      deshacer_lote_de_pilares: { Args: { p_lote: string }; Returns: Json }
      deshacer_reaccion: { Args: { p_opcion: string }; Returns: undefined }
      detener_lote: {
        Args: { p_lote: string; p_motivo: string }
        Returns: undefined
      }
      editar_fuente: {
        Args: {
          p_anio?: number
          p_enlace?: string
          p_id: string
          p_nombre: string
          p_organizador?: string
        }
        Returns: undefined
      }
      editar_guion_como_coni: {
        Args: {
          p_guion: string
          p_pieza: string
          p_revision: Json
          p_texto: string
          p_version: number
        }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      editar_texto_como_coni: {
        Args: {
          p_pieza: string
          p_revision: Json
          p_texto: string
          p_version: number
        }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      editar_texto_linkedin_como_coni: {
        Args: {
          p_pieza: string
          p_revision: Json
          p_texto: string
          p_version: number
        }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      es_coni: { Args: never; Returns: boolean }
      es_mantenedor: { Args: never; Returns: boolean }
      es_uuid_de_texto: { Args: { p_valor: Json }; Returns: boolean }
      espacios_simples: { Args: { p_texto: string }; Returns: string }
      etiqueta_afirmacion: {
        Args: { p_afirmacion: string }
        Returns: {
          autor_id: string | null
          cita: string
          creada_en: string
          dolor: string | null
          emocion: string | null
          etiquetas_antiguas: boolean
          evidencia: string
          excluida: boolean
          gancho: string | null
          id: string
          idioma: string | null
          material_id: string
          modelo_vector: string | null
          palabras: unknown
          parecido_provisorio: number | null
          postura: string | null
          publico: string | null
          tema_id: string | null
          tema_provisorio_id: string | null
          texto: string
          tipo: string
          tramo: number
          ubicacion: Json
          vector: string | null
          voz_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "afirmaciones"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      etiqueta_en_lista: {
        Args: { p_valor: string; p_version: number }
        Returns: boolean
      }
      etiqueta_exigir: {
        Args: { p_campo: string; p_red: string }
        Returns: undefined
      }
      etiqueta_lista_de_campo: { Args: { p_campo: string }; Returns: string }
      etiqueta_marca: {
        Args: {
          p_afirmacion: string
          p_marca: string
          p_marca_id: string
          p_puede_faltar: boolean
          p_red: string
        }
        Returns: {
          afirmacion_id: string
          certeza: string
          creada_en: string
          frase: string | null
          id: string
          marca: string
          origen: string
          por_que: string | null
          red: string
          valor: string
          version_id: number | null
        }
        SetofOptions: {
          from: "*"
          to: "afirmacion_marcas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      etiqueta_version_vigente: {
        Args: { p_lista: string; p_red: string }
        Returns: number
      }
      etiquetas_dudosas: {
        Args: never
        Returns: {
          afirmacion_id: string
          campo: string
          creada_en: string
          marca_id: string
          motivo: string
          red: string
        }[]
      }
      excluir_afirmacion: {
        Args: { p_excluida: boolean; p_id: string }
        Returns: undefined
      }
      exigir_material_sin_repetir: {
        Args: { p_id: string }
        Returns: undefined
      }
      fijar_limite_del_mes: {
        Args: { p_limite: number }
        Returns: {
          fijado_en: string
          fijado_por: string
          limite_usd: number
          mes: string
        }
        SetofOptions: {
          from: "*"
          to: "limites_del_mes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fusionar_autores: {
        Args: { p_destino: string; p_origen: string }
        Returns: undefined
      }
      fusionar_par_de_temas: {
        Args: { p_fusion?: string; p_ganador: string; p_perdedor: string }
        Returns: string
      }
      gastado_de_lote: { Args: { p_lote: string }; Returns: number }
      guardar_acortado: {
        Args: {
          p_carrusel: string
          p_clave: string
          p_explicacion: string
          p_hash_texto: string
          p_laminas: Json
          p_real: number
          p_revision: Json
          p_version: number
        }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      guardar_armado: {
        Args: {
          p_carrusel: string
          p_pdf: string
          p_pngs: string[]
          p_version: number
        }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      guardar_borrador: {
        Args: {
          p_clave: string
          p_guion: string
          p_pieza: string
          p_real: number
          p_respaldo?: Json
          p_revision: Json
          p_texto: string
          p_texto_linkedin?: string
          p_version: number
        }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      guardar_borrador_de_lista: {
        Args: {
          p_cambios: Json
          p_lista: string
          p_motivo: string
          p_red: string
          p_revision: number
          p_valores: Json
        }
        Returns: number
      }
      guardar_carrusel: {
        Args: {
          p_clave: string
          p_hash_texto: string
          p_laminas: Json
          p_pieza: string
          p_real: number
          p_respaldo?: Json
          p_revision: Json
          p_texto_post: string
          p_version: number
        }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      guardar_opciones_taller: {
        Args: {
          p_costo: number
          p_intento: number
          p_opciones: Json
          p_ronda: string
        }
        Returns: boolean
      }
      guardar_pares_de_debate: { Args: { p_pares: Json }; Returns: Json }
      guardar_secreto: {
        Args: { p_nombre: string; p_valor: string }
        Returns: undefined
      }
      guardar_sugerencias: { Args: { p_sugerencias: Json }; Returns: number }
      guardar_token_meta: {
        Args: { p_expira_en: string; p_token: string }
        Returns: undefined
      }
      guardar_voces: {
        Args: { p_material: string; p_voces: Json }
        Returns: {
          autor_id: string
          de_coni: boolean
          estado: string
          etiqueta: string
          rol: string
          voz_id: string
        }[]
      }
      guardar_voces_de_atribucion: {
        Args: { p_material: string; p_voces: Json }
        Returns: {
          autor_id: string
          de_coni: boolean
          estado: string
          etiqueta: string
          rol: string
          voz_id: string
        }[]
      }
      huella_de_asignaciones: { Args: never; Returns: string }
      huella_de_debate: {
        Args: { p_postura: string; p_texto: string }
        Returns: string
      }
      ideas_filtradas: {
        Args: { p_filtros: Json; p_ver_ocultas: boolean }
        Returns: {
          id: string
        }[]
      }
      importar_excel_linkedin: {
        Args: {
          p_medido_en: string
          p_posts: Json
          p_seguidores?: number
          p_semana: string
        }
        Returns: number
      }
      interes_con_peso: {
        Args: { p_red?: string }
        Returns: {
          anclado: boolean
          nivel: string
          peso: number
          red: string
          renovado_en: string
          se_apaga: boolean
          tema_id: string
          valor: number
        }[]
      }
      leer_secreto: { Args: { p_nombre: string }; Returns: string }
      liberar_gasto: {
        Args: { p_clave: string; p_sin_cobro?: boolean }
        Returns: {
          clave: string
          creado_en: string
          estado: string
          estimado_usd: number
          id: number
          lote_id: string | null
          mes: string
          paso: string
          pieza_id: string | null
          proveedor: string
          real_usd: number | null
          reservado_por: string | null
          sin_cobro: boolean
        }
        SetofOptions: {
          from: "*"
          to: "gastos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      limite_del_mes: { Args: { p_ahora?: string }; Returns: number }
      limpiar_huellas_de_prueba: { Args: { p_ahora: string }; Returns: Json }
      linkedin_conectado: { Args: never; Returns: boolean }
      lista_activo: {
        Args: { p_valor: string; p_valores: Json }
        Returns: boolean
      }
      lista_asignar: {
        Args: {
          p_lista: string
          p_marcas: string[]
          p_red: string
          p_valor: string
        }
        Returns: number
      }
      lista_exigir: {
        Args: { p_lista: string; p_red: string; p_solo_coni: boolean }
        Returns: undefined
      }
      lista_fusionar: {
        Args: {
          p_destino: string
          p_lista: string
          p_por_que: string
          p_red: string
          p_valor: string
          p_version: number
        }
        Returns: number
      }
      lista_marcas: { Args: { p_lista: string }; Returns: string[] }
      lista_tiene: {
        Args: { p_valor: string; p_valores: Json }
        Returns: boolean
      }
      lista_valida: {
        Args: { p_lista: string; p_red: string }
        Returns: boolean
      }
      lista_validar: {
        Args: {
          p_cambios: Json
          p_lista: string
          p_red: string
          p_valores: Json
          p_vigente: Json
        }
        Returns: undefined
      }
      llenar_lote_de_etiquetas: {
        Args: { p_lote: string; p_semana: string }
        Returns: undefined
      }
      llenar_lote_de_preguntas: {
        Args: { p_lote: string; p_semana: string }
        Returns: undefined
      }
      lo_que_no_calzo: {
        Args: never
        Returns: {
          afirmacion_id: string
          creada_en: string
          frase: string
          lista: string
          marca: string
          marca_id: string
          por_que: string
          red: string
          red_de_marca: string
          texto: string
        }[]
      }
      lote_de_la_semana: {
        Args: never
        Returns: {
          afirmacion_id: string
          campo: string
          hecha: boolean
          marca_id: string
          motivo: string
          posicion: number
          red: string
        }[]
      }
      mantener_lotes: { Args: never; Returns: number }
      marcar_autor_para_borrar: {
        Args: { p_borrar: boolean; p_id: string }
        Returns: undefined
      }
      marcar_aviso_a_federico_enviado: {
        Args: { p_clave: string }
        Returns: undefined
      }
      marcar_disparo_fallido: { Args: { p_id: string }; Returns: undefined }
      marcar_inventario_revisado: { Args: never; Returns: string }
      marcar_material_para_borrar: {
        Args: { p_borrar: boolean; p_id: string }
        Returns: undefined
      }
      marcar_pausa_avisada: { Args: { p_id: string }; Returns: undefined }
      marcar_subido_como_coni: {
        Args: {
          p_destino: string
          p_enlace: string
          p_pieza: string
          p_version: number
        }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      materiales_de_fuente: { Args: { p_id: string }; Returns: number }
      materiales_repetidos: {
        Args: { p_enlaces: string[]; p_huellas: string[]; p_menos?: string }
        Returns: {
          enlace: string
          estado: string
          huella: string
          material_id: string
          subido_en: string
          titulo: string
        }[]
      }
      modelo_de_huellas_vigente: { Args: never; Returns: string }
      motivo_lote_en_pausa: { Args: never; Returns: string }
      motor_afirmaciones_de_tema: {
        Args: { p_limite: number; p_tema: string }
        Returns: {
          autor: string
          cita: string
          dolor: string
          emocion: string
          evidencia: string
          id: string
          publico: string
          texto: string
          tipo: string
        }[]
      }
      motor_pares: {
        Args: { p_minimo_autores: number; p_por_pilares_de_red?: boolean }
        Returns: {
          a: string
          autores_comunes: number
          b: string
          puente: number
        }[]
      }
      motor_temas: {
        Args: never
        Returns: {
          afirmaciones: number
          autores: number
          cubierto_por_coni: boolean
          evidencia_fuerte: number
          nombre: string
          pilar: string
          pilares: string[]
          tema_id: string
        }[]
      }
      nombre_de_enfoque: { Args: { p: string }; Returns: string }
      olvidar_visitas_clic: { Args: { p_antes_de: string }; Returns: number }
      palabras_de: { Args: { p_texto: string }; Returns: string[] }
      palabras_de_laminas: { Args: { p_laminas: Json }; Returns: string }
      palabras_de_tema: {
        Args: { p_alias: string[]; p_nombre: string }
        Returns: unknown
      }
      palabras_sueltas: { Args: { p_texto: string }; Returns: unknown }
      pares_para_debate: {
        Args: { p_limite?: number; p_umbral: number }
        Returns: Json
      }
      pausar_lote: { Args: { p_lote: string }; Returns: undefined }
      pedir_cambio_de_carrusel: {
        Args: { p_pedido: string; p_pieza: string; p_version: number }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      pedir_combinacion: {
        Args: {
          p_entrada: string
          p_idea_origen?: string
          p_sugerencia?: string
          p_temas: string[]
        }
        Returns: Json
      }
      pedir_lectura_de_pantalla: { Args: { p_id: string }; Returns: undefined }
      pedir_mas_opciones: { Args: { p_combinacion: string }; Returns: string }
      pilares_automaticos_de_tema: {
        Args: { p_filas: Json; p_tema: string }
        Returns: number
      }
      poner_material_en_cola: { Args: { p_id: string }; Returns: boolean }
      pregunta_pendiente: {
        Args: { p_red: string; p_tema: string }
        Returns: boolean
      }
      preguntas_de_la_semana: {
        Args: never
        Returns: {
          estado: string
          posicion: number
          red: string
          renovado_en: string
          tema_id: string
          tipo: string
        }[]
      }
      proponer_fechas: {
        Args: { p_fechas: string[]; p_piezas: string[] }
        Returns: undefined
      }
      publicar_lista: {
        Args: {
          p_lista: string
          p_motivo: string
          p_red: string
          p_revision?: number
        }
        Returns: Json
      }
      publicar_transparencia: {
        Args: { p_motivo: string; p_texto: string }
        Returns: number
      }
      quitar_marca: {
        Args: {
          p_afirmacion: string
          p_marca: string
          p_marca_id?: string
          p_red: string
        }
        Returns: undefined
      }
      reaccionar_opcion: {
        Args: {
          p_gancho?: string
          p_motivo?: string
          p_opcion: string
          p_reaccion: string
        }
        Returns: string
      }
      recalcular_tema: { Args: { p_tema: string }; Returns: undefined }
      rechazar_diseno_que_no_cabe: {
        Args: { p_carrusel: string; p_explicacion: string; p_version: number }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reclamar_aviso_a_federico: {
        Args: { p_clave: string; p_entidad_id: string; p_tipo: string }
        Returns: string
      }
      reclamar_aviso_de_pausa: { Args: { p_id: string }; Returns: boolean }
      recordar_rechazo_de_coni: {
        Args: { p_a: string; p_b: string }
        Returns: undefined
      }
      registrar_atribucion: {
        Args: { p_filas: Json; p_material: string }
        Returns: undefined
      }
      registrar_clic: {
        Args: { p_dia: string; p_enlace: string; p_visitante: string }
        Returns: boolean
      }
      registrar_material: {
        Args: { p_archivos?: Json; p_datos: Json; p_id: string }
        Returns: Json
      }
      reintentar_lote: { Args: { p_lote: string }; Returns: string[] }
      reintentar_material: { Args: { p_id: string }; Returns: undefined }
      reintentar_ronda: { Args: { p_ronda: string }; Returns: number }
      renombrar_categoria: {
        Args: { p_id: string; p_nombre: string }
        Returns: undefined
      }
      reprocesar_material: { Args: { p_id: string }; Returns: undefined }
      reservar_envio_linkedin: {
        Args: { p_pieza: string; p_version: number }
        Returns: number
      }
      reservar_gasto: {
        Args: {
          p_ahora?: string
          p_clave: string
          p_estimado: number
          p_firmado?: boolean
          p_paso: string
          p_pieza: string
          p_proveedor: string
          p_reabrir?: boolean
          p_reservado_por?: string
        }
        Returns: {
          clave: string
          creado_en: string
          estado: string
          estimado_usd: number
          id: number
          lote_id: string | null
          mes: string
          paso: string
          pieza_id: string | null
          proveedor: string
          real_usd: number | null
          reservado_por: string | null
          sin_cobro: boolean
        }
        SetofOptions: {
          from: "*"
          to: "gastos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reservar_gasto_general: {
        Args: {
          p_ahora?: string
          p_clave: string
          p_estimado: number
          p_paso: string
          p_proveedor: string
        }
        Returns: {
          clave: string
          creado_en: string
          estado: string
          estimado_usd: number
          id: number
          lote_id: string | null
          mes: string
          paso: string
          pieza_id: string | null
          proveedor: string
          real_usd: number | null
          reservado_por: string | null
          sin_cobro: boolean
        }
        SetofOptions: {
          from: "*"
          to: "gastos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resolver_filas_de_pilares: {
        Args: { p_filas: Json }
        Returns: {
          es_capa: boolean
          fuerza: string
          pilar_id: string
          red: string
        }[]
      }
      respaldo_de_idea: {
        Args: { p_idea: string; p_limite: number }
        Returns: Json
      }
      restaurar_ideas: { Args: { p_ids: string[] }; Returns: string[] }
      revertir_atribucion: {
        Args: { p_materiales: string[] }
        Returns: {
          autores: number
          revertidas: number
          voces: number
        }[]
      }
      revertir_prueba_de_modelo: { Args: { p_prueba: string }; Returns: Json }
      revertir_traduccion: {
        Args: { p_desde: string }
        Returns: {
          omitidas: number
          revertidas: number
        }[]
      }
      revisar_lote: { Args: { p_material: string }; Returns: string }
      ritmos_de_interes: {
        Args: never
        Returns: {
          meses: number
          red: string
        }[]
      }
      seguir_lote: { Args: { p_lote: string }; Returns: string[] }
      semana_del_taller: { Args: never; Returns: string }
      siguiente_version_de_guion: { Args: { p_pieza: string }; Returns: number }
      sin_repetidos: { Args: { p: string[] }; Returns: boolean }
      soltar_aviso_a_federico: { Args: { p_clave: string }; Returns: undefined }
      soltar_aviso_de_pausa: { Args: { p_id: string }; Returns: undefined }
      soltar_material_de_lote: {
        Args: { p_corrida: string; p_material: string }
        Returns: string
      }
      soltar_tema: {
        Args: { p_red: string; p_tema: string }
        Returns: undefined
      }
      taller_comun: { Args: { p_temas: string[] }; Returns: Json }
      taller_pares: {
        Args: { p_minimo_autores: number }
        Returns: {
          a: string
          autores_comunes: number
          b: string
          puente: number
        }[]
      }
      tema_mas_cercano: {
        Args: { p_umbral: number; p_vector: string }
        Returns: {
          similitud: number
          tema_id: string
        }[]
      }
      temas_de_pilar: {
        Args: { p_pilar: string }
        Returns: {
          actualizado_en: string | null
          afirmaciones: number | null
          alias: string[] | null
          autores: number | null
          categoria_id: string | null
          creado_en: string | null
          cubierto_por_coni: boolean | null
          descripcion: string | null
          evidencia: Json | null
          id: string | null
          nombre: string | null
          ultima_afirmacion: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "temas_resumen"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      temas_de_red: {
        Args: { p_pilar?: string; p_red: string }
        Returns: {
          actualizado_en: string
          afirmaciones: number
          alias: string[]
          autores: number
          categoria_id: string
          creado_en: string
          cubierto_por_coni: boolean
          descripcion: string
          evidencia: Json
          id: string
          nombre: string
          tratado: boolean
          ultima_afirmacion: string
        }[]
      }
      temas_parecidos: {
        Args: { p_umbral: number }
        Returns: {
          a: string
          b: string
          similitud: number
        }[]
      }
      temas_por_palabras: {
        Args: { p_texto: string }
        Returns: {
          id: string
          nombre: string
        }[]
      }
      terminar_lote: { Args: { p_lote: string }; Returns: boolean }
      tomar_lote: {
        Args: { p_lote: string }
        Returns: {
          archivos: number
          autor_id: string | null
          cancelado_en: string | null
          creado_en: string
          creado_por: string
          declaracion_sin_pacientes_en: string
          desglose: Json
          estimado_max_usd: number
          estimado_min_usd: number
          fuente_id: string | null
          id: string
          motivo_pausa: string | null
          pausado_en: string | null
          repetidos: number
          rol: string
          sin_subir: number
          subida_cerrada_en: string | null
          subida_cortada: boolean
          terminado_en: string | null
          tope_usd: number | null
        }
        SetofOptions: {
          from: "*"
          to: "lotes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      tomar_para_publicar: {
        Args: { p_ahora: string; p_arriendo_segundos?: number }
        Returns: {
          actualizada_en: string
          archivos_borrados_en: string | null
          audio_id: string | null
          avatar_id: string | null
          cambios_de_texto: number
          contenedor_clave: string | null
          contenedor_id: string | null
          creada_en: string
          destinos: string[]
          estado: Database["public"]["Enums"]["estado_pieza"]
          estado_antes_del_error:
            | Database["public"]["Enums"]["estado_pieza"]
            | null
          explicacion: string | null
          guion: string | null
          id: string
          idea_id: string | null
          intento: number
          media_id: string | null
          pedido_de_cambio: string | null
          permalink: string | null
          publicacion_enviada_en: string | null
          publicacion_reclamada_hasta: string | null
          puerta1_en: string | null
          puerta1_formula: number | null
          puerta1_hash: string | null
          puerta1_por: string | null
          puerta2_carrusel_id: string | null
          puerta2_en: string | null
          puerta2_formula: number | null
          puerta2_hash_texto: string | null
          puerta2_por: string | null
          puerta2_publicar_en: string | null
          puerta2_video_id: string | null
          render_id: string | null
          respaldo: Json | null
          revision: Json
          texto: string | null
          texto_linkedin: string | null
          tipo: string
          titulo: string
          version: number
          video_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "piezas"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      tope_de_lote: {
        Args: { p_lote: Database["public"]["Tables"]["lotes"]["Row"] }
        Returns: number
      }
      transparencia_vigente: {
        Args: never
        Returns: {
          creada_en: string
          texto: string
        }[]
      }
      unaccent_inmutable: { Args: { texto: string }; Returns: string }
      unir_temas_a_mano: { Args: { p_a: string; p_b: string }; Returns: string }
      usar_termino: {
        Args: { p_modelo: string; p_texto: string }
        Returns: string
      }
      usos_de_lista: {
        Args: { p_lista: string; p_red: string }
        Returns: {
          usos: number
          valor: string
        }[]
      }
      validar_filtros_de_busqueda: {
        Args: { p_filtros: Json }
        Returns: undefined
      }
      valores_de_vocabulario_validos: {
        Args: { lista: string; valores: Json }
        Returns: boolean
      }
      voces_de_la_semana: {
        Args: never
        Returns: {
          hecha: boolean
          posicion: number
          voz_id: string
        }[]
      }
      volver_a_transparencia: { Args: { p_version: number }; Returns: number }
      volver_a_version: { Args: { p_version_id: number }; Returns: undefined }
    }
    Enums: {
      estado_pieza:
        | "idea"
        | "guion_en_proceso"
        | "guion_por_aprobar"
        | "guion_aprobado"
        | "grabando_voz"
        | "en_render"
        | "subtitulando"
        | "video_por_aprobar"
        | "armando_carrusel"
        | "carrusel_por_aprobar"
        | "programado"
        | "publicado"
        | "error_produccion"
        | "error_publicacion"
        | "descartado"
        | "para_subir_a_mano"
        | "publicado_a_mano"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      estado_pieza: [
        "idea",
        "guion_en_proceso",
        "guion_por_aprobar",
        "guion_aprobado",
        "grabando_voz",
        "en_render",
        "subtitulando",
        "video_por_aprobar",
        "armando_carrusel",
        "carrusel_por_aprobar",
        "programado",
        "publicado",
        "error_produccion",
        "error_publicacion",
        "descartado",
        "para_subir_a_mano",
        "publicado_a_mano",
      ],
    },
  },
} as const


# Analytics Lab: identidades globais

No Design Playground, **Identidade visual** reúne tema, paleta global e
acabamento da navbar. Os cinco acabamentos são independentes. O padrão é
Corporate Sapphire no escuro, Petroleum Ice no claro e Liquid Glass.

As cores homologadas estão em `globalPalettes`, em
`analytics_lab/assets/lab-static/identity.mjs`. A interface deriva contraste,
hover, seleção e superfícies elevadas dessas cores. As séries analíticas,
escalas do mapa, status, sparklines e o card verde Obsidian mantêm os tokens
próprios.

O estado local e o JSON guardam `globalPaletteLight`, `globalPaletteDark`
e `sidebarFinish`. A chave antiga `sidebarPalette` migra para a paleta
escura se não houver escolha explícita nesse tema. A paleta analítica
anterior continua sendo lida, sem vínculo com a paleta global.

A publicação ocorre só em `feature/analytics-lab-01` e no serviço isolado
`analytics-lab-01.service`. Não integra a aplicação oficial.

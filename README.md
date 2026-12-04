# Rotulador de Imagens

Aplicação web full stack para **rotulação de imagens com caixas delimitadoras (bounding boxes)**, com **pré-rotulação automática por IA** e exportação do dataset no **formato COCO**, usado no treinamento de modelos de visão computacional.

## Demonstração

![Galeria de imagens](docs/galeria.png)

![Ferramenta de anotação](docs/anotacao.png)

![Sugestão automática de rótulos](docs/sugestao-ia.png)

## Funcionalidades

- Upload de várias imagens de uma vez
- Galeria com a contagem de rótulos de cada imagem
- Ferramenta de anotação: clique e arraste sobre a imagem para desenhar uma caixa e dê um nome (rótulo) a ela
- **Sugestão automática de rótulos** com um modelo de detecção de objetos (YOLO), que o usuário revisa e corrige
- Remoção de rótulos e persistência no banco de dados
- Exportação de todo o dataset em JSON no formato COCO (coordenadas em pixels)

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Front-end | Angular (componentes standalone, signals) |
| Back-end | C# / .NET (Minimal API) |
| Banco de dados | SQL (SQLite via Entity Framework Core) |
| Serviço de IA | Python, FastAPI e YOLO (Ultralytics) |
| Versionamento | Git |

## Arquitetura

```
Angular (4200)  ->  API .NET (5175)  ->  Serviço Python (8000)
                         |                     |
                      SQLite              modelo YOLO
```

O front-end nunca fala direto com o serviço de IA: a API .NET lê a imagem, envia ao serviço Python, recebe as caixas detectadas e as grava no banco como rótulos.

## Como funciona

**Coordenadas.** As caixas são salvas como **proporção da imagem** (valores de 0 a 1). Assim elas continuam no lugar certo em qualquer tamanho de tela. Na exportação, o front-end lê o tamanho real de cada imagem e converte as proporções para pixels, no formato `bbox: [x, y, largura, altura]` do COCO.

**Pré-rotulação.** O serviço Python usa o modelo `yolo11n`, treinado em 80 classes de objetos comuns (pessoa, carro, cachorro etc.). Os rótulos sugeridos saem em inglês, como no treinamento do modelo.

**Sem duplicatas.** Antes de salvar uma caixa sugerida, a API compara com as já existentes na imagem usando o **IoU** (interseção sobre união). Se houver uma caixa com o mesmo rótulo e IoU acima de 0,5, a sugestão é descartada. Assim, pedir sugestões mais de uma vez não duplica nada.

## Como rodar

Requisitos: SDK do .NET (versão compatível com `api/Api.csproj`), Node.js com Angular CLI e Python 3.12 ou 3.13. São três terminais.

```bash
# 1. Serviço de IA (porta 8000)
cd ai
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt
uvicorn main:app --port 8000

# 2. API (porta 5175)
cd api
dotnet run

# 3. Front-end (porta 4200)
cd web
npm install
ng serve
```

Acesse `http://localhost:4200`. Na primeira execução do serviço Python, o arquivo do modelo é baixado automaticamente.

## Endpoints da API

| Método | Rota | Descrição |
|---|---|---|
| POST | `/images` | Envia uma imagem |
| GET | `/images` | Lista imagens com seus rótulos |
| GET | `/images/{id}/annotations` | Lista os rótulos de uma imagem |
| POST | `/images/{id}/annotations` | Cria um rótulo |
| POST | `/images/{id}/suggest` | Gera rótulos automáticos pelo serviço de IA |
| DELETE | `/annotations/{id}` | Remove um rótulo |

## Próximos passos

- Autenticação de usuários e projetos separados
- Aceitar ou rejeitar sugestões da IA antes de gravá-las
- Deploy em nuvem

## Créditos

O modelo de detecção é o YOLO da [Ultralytics](https://github.com/ultralytics/ultralytics), distribuído sob licença AGPL-3.0.
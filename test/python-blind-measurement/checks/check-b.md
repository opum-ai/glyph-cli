GCLI-174 check unit B: labels for all 52 sites (attrs 14, pydantic 20, luigi 18), each from reading the pinned checkout. I read only the b/ inputs and the three checkouts, ran nothing, and wrote no files.

Result: attrs 11 true / 3 false, pydantic 13 true / 7 false, luigi 9 true / 9 false. No site is excluded.

Every site with more than one listed target is a def or class line, or sits in a docstring, so none needed choosing between targets.

## attrs (14)
| drawIndex | file:line:column | verdict | category | reached target {file:line:col qual} |
|---|---|---|---|---|
| 2 | src/attr/validators.py:391:49 | true | D | src/attr/validators.py:317:5 is_callable |
| 4 | src/attr/setters.py:11:5 | false | — | — (the `def pipe` line) |
| 10 | src/attr/_make.py:474:46 | true | D | src/attr/_make.py:2451:5 _default_init_alias_for |
| 12 | src/attr/converters.py:114:13 | false | — | — (a def line) |
| 16 | src/attr/_make.py:2175:61 | true | K | src/attr/_make.py:3205:9 Converter._fmt_converter_call |
| 23 | src/attr/_make.py:2137:44 | true | K | src/attr/_make.py:3205:9 Converter._fmt_converter_call |
| 27 | src/attr/validators.py:695:57 | false | — | — (docstring of not_) |
| 31 | src/attr/_make.py:1916:21 | true | D | src/attr/_make.py:1852:5 _make_repr_script |
| 36 | src/attr/_funcs.py:134:25 | true | D | src/attr/_funcs.py:152:5 _asdict_anything |
| 41 | src/attr/_make.py:1844:33 | true | D | src/attr/_make.py:1634:5 _generate_unique_filename |
| 45 | src/attr/_make.py:793:13 | true | D | src/attr/_make.py:1634:5 _generate_unique_filename |
| 55 | src/attr/_make.py:1202:16 | true | K* | src/attr/_compat.py:116:9 _lazy_is_generator.is_gen |
| 61 | src/attr/_make.py:942:33 | true | D | src/attr/_make.py:509:5 _make_cached_property_getattr |
| 68 | src/attr/validators.py:70:16 | true | D | src/attr/_config.py:23:5 get_run_validators |

- **16 and 23:** each call is inside f-string braces, so it is a real call. The receiver `converter` is a parameter annotated `Converter`, and `_fmt_converter_call` has only one def.
- *55: no category fits exactly. `is_gen` is unpacked from `sa_attrs[name]`, and every value in that dict is built at 1179–1183 by `_lazy_is_generator(on_setattr)`, which always returns its nested `is_gen` closure. It is labelled true because only one same-name target exists.

## pydantic (20)
| drawIndex | file:line:column | verdict | category | reached target |
|---|---|---|---|---|
| 4 | pydantic/experimental/pipeline.py:378:21 | true | S | pydantic/experimental/pipeline.py:380:9 _Pipeline._apply_pipeline |
| 8 | pydantic/main.py:231:68 | true | D | pydantic/_internal/_model_construction.py:72:5 NoInitField |
| 10 | pydantic/types.py:961:27 | false | — | — (inside the ImportString docstring, 910–987) |
| 11 | pydantic/_internal/_decorators.py:714:29 | true | D | pydantic/_internal/_decorators.py:721:5 unwrap_wrapped_function |
| 12 | pydantic/main.py:693:35 | true | D | pydantic/_internal/_typing_extra.py:134:5 parent_frame_namespace |
| 24 | pydantic/_internal/_generate_schema.py:405:60 | true | S | pydantic/_internal/_generate_schema.py:518:9 GenerateSchema._set_schema |
| 25 | pydantic/mypy.py:903:21 | true | S | pydantic/mypy.py:1137:9 PydanticModelTransformer.get_field_arguments |
| 29 | pydantic/json_schema.py:2974:44 | true | N | pydantic/json_schema.py:2949:9 _decimal_serialization_pattern.frac_part |
| 31 | pydantic/_internal/_discriminated_union.py:368:25 | true | S | pydantic/_internal/_discriminated_union.py:321:9 _ApplyInferredDiscriminator._infer_discriminator_values_for_choice |
| 35 | pydantic/_internal/_utils.py:73:5 | false | — | — (fenced example in a docstring) |
| 39 | pydantic/_internal/_generics.py:499:31 | true | D | pydantic/_internal/_generics.py:550:5 _early_cache_key |
| 46 | pydantic/_internal/_discriminated_union.py:217:34 | false | — | — (pydantic_core.core_schema.union_schema, a different module) |
| 48 | pydantic/types.py:804:11 | false | — | — (a class line inside the constr docstring, 766–824) |
| 60 | pydantic/_internal/_type_refs.py:128:25 | true | D | pydantic/_internal/_type_refs.py:19:5 _args_ref |
| 62 | pydantic/type_adapter.py:285:30 | true | D | pydantic/plugin/_schema_validator.py:21:5 create_schema_validator |
| 73 | pydantic/types.py:2851:32 | false | — | — (inside the Tag docstring, 2808–2877) |
| 85 | pydantic/json_schema.py:2214:49 | true | S | pydantic/json_schema.py:2386:9 GenerateJsonSchema.get_title_from_name |
| 87 | pydantic/_internal/_utils.py:176:9 | false | — | — (doctest in a docstring) |
| 91 | pydantic/types.py:1613:13 | false | — | — (inside the Secret docstring, 1568–1676) |
| 100 | pydantic/json_schema.py:2509:25 | true | S | pydantic/json_schema.py:2445:9 GenerateJsonSchema.get_defs_ref |

- **24:** the call is in a lambda in the `_handlers` class-level dict, and its parameter is named `self`. Every call of a handler passes the GenerateSchema instance (`self._handlers[obj](self, obj)` at 813, 1327 and 2277; 1142 reads it by `.get`). The package defines `_set_schema` once and has no GenerateSchema subclass.
- **29 and 60:** each call is inside f-string braces.

## luigi (18)
| drawIndex | file:line:column | verdict | category | reached target |
|---|---|---|---|---|
| 5 | luigi/worker.py:442:16 | true | D | luigi/worker.py:423:5 check_complete_cached |
| 8 | luigi/contrib/hadoop.py:620:16 | false | — | — (`output` is a StringIO, line 612) |
| 23 | luigi/server.py:255:49 | true | K** | luigi/db_task_history.py:193:9 DbTaskHistory.find_task_by_task_id |
| 24 | luigi/contrib/redis_store.py:81:9 | false | — | — (a def line) |
| 27 | luigi/contrib/azureblob.py:240:9 | false | — | — (a def line) |
| 29 | luigi/parameter.py:1130:15 | false | — | — (a class line) |
| 30 | luigi/contrib/hadoop.py:743:40 | true | S | luigi/contrib/hadoop.py:732:9 BaseHadoopJobTask.requires_hadoop |
| 38 | luigi/task.py:273:13 | false | — | — (a def line) |
| 44 | luigi/contrib/s3.py:579:9 | false | — | — (a def line) |
| 50 | luigi/contrib/mysqldb.py:126:9 | false | — | — (a def line) |
| 61 | luigi/contrib/bigquery.py:154:35 | true | D | luigi/contrib/gcp.py:19:5 get_authenticate_kwargs |
| 62 | luigi/execution_summary.py:414:16 | true | D | luigi/execution_summary.py:317:5 _get_comments |
| 69 | luigi/tools/range.py:149:9 | false | — | — (a def line) |
| 74 | luigi/worker.py:1201:28 | true | D | luigi/task_register.py:249:5 load_task |
| 78 | luigi/contrib/beam_dataflow.py:316:14 | true | S | luigi/contrib/beam_dataflow.py:263:9 BeamDataflowJobTask.on_successful_run |
| 81 | luigi/worker.py:786:18 | true | S | luigi/worker.py:793:9 Worker._email_error |
| 84 | luigi/task.py:615:9 | false | — | — (a def line) |
| 86 | luigi/scheduler.py:1466:89 | true | S | luigi/scheduler.py:1291:9 Scheduler._upstream_status |

- **74:** `load_task` is imported from luigi.task_register at worker.py:60.
- **\*\*23 is the one close call.** `Scheduler.task_history` returns `_task_history`, which can be an injected `task_history_impl`, `DbTaskHistory()` or `history.NopHistory()` (scheduler.py:693–699). `find_task_by_task_id` is defined only once in the package, at db_task_history.py:193, so no second same-name target exists. That makes it true under the sheet's definition of excluded. Another labeller could reasonably read the value-dependent receiver as excluded.
